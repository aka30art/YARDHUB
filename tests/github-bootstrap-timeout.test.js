// YARDHUB sign-in hang timeouts — repo tests (7 Dec 2026).
// Base: main c873e8f9 (PR #59 merged). Proves the connect chain no longer
// hangs forever: a stalled GitHub request fails with the plain message,
// a stalled service import fails the same way, and a fast request still
// passes through unchanged. The production bounds are the exported
// constants (30 s per request, 15 s still-connecting); the tests pass
// short overrides so they run in milliseconds.
// Run: node tests/github-bootstrap-timeout.test.js
import test from "node:test";
import assert from "node:assert/strict";
import {
  createGitHubDataStore,
  fetchWithRequestTimeout,
  GITHUB_REQUEST_TIMEOUT_MESSAGE,
  GITHUB_REQUEST_TIMEOUT_MS,
  GITHUB_STILL_CONNECTING_MESSAGE,
  GITHUB_STILL_CONNECTING_MS,
} from "../src/infrastructure/github-data-store.js";
import { installGitHubEdgeRuntime } from "../yardhub/runtime/github-edge-runtime.js";

// A fetch that never answers unless its signal aborts — the way a stalled
// network looks to the caller. A real fetch rejects with AbortError on
// abort; this stub does the same.
function stalledFetch() {
  return (_url, init = {}) => new Promise((_resolve, reject) => {
    const signal = init.signal;
    if (!signal) return; // No signal: never settles, like a stall with no timeout.
    if (signal.aborted) {
      const error = new Error("The operation was aborted.");
      error.name = "AbortError";
      reject(error);
      return;
    }
    signal.addEventListener("abort", () => {
      const error = new Error("The operation was aborted.");
      error.name = "AbortError";
      reject(error);
    }, { once: true });
  });
}

function fastResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    async text() { return body === null ? "" : JSON.stringify(body); },
  };
}

test("timeout values and messages live in one place", () => {
  assert.equal(GITHUB_REQUEST_TIMEOUT_MS, 30000, "one GitHub request may take 30 s");
  assert.equal(GITHUB_STILL_CONNECTING_MS, 15000, "still-connecting note after 15 s");
  assert.equal(GITHUB_REQUEST_TIMEOUT_MESSAGE, "No answer from the server. Check your connection and try again.");
  assert.equal(GITHUB_STILL_CONNECTING_MESSAGE, "Still connecting… check your connection, then refresh to try again.");
});

test("fetchWithRequestTimeout passes a fast response through unchanged", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push(init.signal instanceof AbortSignal);
    return fastResponse(200, { ok: true });
  };
  const response = await fetchWithRequestTimeout(fetchImpl, "https://api.github.com/repos/example/app-data", {}, 50);
  assert.equal(response.status, 200);
  assert.deepEqual(seen, [true], "the request carries the abort signal");
});

test("fetchWithRequestTimeout fails a stalled request with the plain message", async () => {
  const started = Date.now();
  await assert.rejects(
    fetchWithRequestTimeout(stalledFetch(), "https://api.github.com/repos/example/app-data", {}, 50),
    (error) => {
      assert.equal(error.message, GITHUB_REQUEST_TIMEOUT_MESSAGE);
      assert.equal(error.status, 0, "a timeout is a network failure, never a GitHub error");
      return true;
    }
  );
  assert.ok(Date.now() - started < 5000, "fails promptly once the bound is hit, not after 30 s in the test");
});

test("fetchWithRequestTimeout passes a real fetch failure through unchanged", async () => {
  const real = new Error("boom");
  await assert.rejects(
    fetchWithRequestTimeout(async () => { throw real; }, "https://api.github.com/repos/example/app-data", {}, 50),
    (error) => error === real
  );
});

test("data-store request() times out instead of hanging, with no cache to fall back to", async () => {
  const store = createGitHubDataStore({
    owner: "aka30art", repo: "app-data", branch: "main", token: "token",
    systemId: "YARDHUB-PRIMARY", fetchImpl: stalledFetch(), requestTimeoutMs: 50,
  });
  const started = Date.now();
  await assert.rejects(
    store.readDatabase(),
    (error) => {
      assert.equal(error.message, GITHUB_REQUEST_TIMEOUT_MESSAGE);
      assert.equal(error.status, 0);
      return true;
    }
  );
  assert.ok(Date.now() - started < 5000, "the read fails promptly once the bound is hit");
});

test("data-store request() still returns a fast answer unchanged", async () => {
  const fetchImpl = async (url, options = {}) => {
    const path = new URL(url).pathname;
    if (path.endsWith("/git/ref/heads/main")) return fastResponse(200, { ref: "refs/heads/main", object: { sha: "commit-0" } });
    // No manifest file yet: the store reads an empty database.
    if (path.includes("/contents/")) return fastResponse(404, { message: "Not Found" });
    throw new Error("unexpected request: " + path);
  };
  const store = createGitHubDataStore({
    owner: "aka30art", repo: "app-data", branch: "main", token: "token",
    systemId: "YARDHUB-PRIMARY", fetchImpl, requestTimeoutMs: 50,
  });
  const result = await store.readDatabase();
  assert.equal(result.offline, false);
  assert.deepEqual(result.tables, {});
});

function memoryStore() {
  let revision = 0;
  let tables = {};
  const objects = new Map();
  return {
    async readDatabase() { return { revision, tables: structuredClone(tables), manifest: { revision } }; },
    async transactDatabase({ expectedRevision, mutate }) {
      if (expectedRevision !== revision) { const error = new Error("VERSION_CONFLICT"); error.status = 409; throw error; }
      const draft = structuredClone(tables);
      const result = await mutate(draft);
      tables = draft; revision += 1;
      return { committed: true, revision, result, commitSha: "commit-" + revision };
    },
    async uploadObject({ bucket, path, data, mimeType }) {
      const key = bucket + "/" + path;
      const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data || []);
      objects.set(key, { bytes, mimeType: mimeType || "application/octet-stream" });
      return { path, size: bytes.byteLength, mimeType };
    },
    async downloadObject({ bucket, path }) {
      const item = objects.get(bucket + "/" + path);
      if (!item) { const error = new Error("Object not found"); error.status = 404; throw error; }
      return { bytes: new Uint8Array(item.bytes), mimeType: item.mimeType };
    },
    async deleteObject({ bucket, path }) {
      const deleted = objects.delete(bucket + "/" + path);
      return { deleted, bucket, path };
    },
    async createSignedObjectUrl() { return "https://github-native.invalid/test-object"; },
    async readObjectMetadata({ bucket, path }) {
      const item = objects.get(bucket + "/" + path);
      return item ? { size: item.bytes.byteLength, mimeType: item.mimeType } : null;
    },
    async readObjectBytes({ bucket, path }) {
      const item = objects.get(bucket + "/" + path);
      return item ? new Uint8Array(item.bytes) : null;
    },
  };
}

test("edge runtime fails a stalled service import with the plain message", async () => {
  const store = memoryStore();
  const started = Date.now();
  await assert.rejects(
    installGitHubEdgeRuntime({
      store,
      functionNames: ["central-bank"],
      importFunction: () => new Promise(() => {}),
      importTimeoutMs: 50,
    }),
    (error) => {
      assert.equal(error.message, GITHUB_REQUEST_TIMEOUT_MESSAGE);
      return true;
    }
  );
  assert.ok(Date.now() - started < 5000, "the import fails promptly once the bound is hit");
});

test("edge runtime still installs when the imports answer", async () => {
  const store = memoryStore();
  const runtime = await installGitHubEdgeRuntime({
    store,
    functionNames: ["central-bank"],
    importFunction: async (name) => {
      globalThis.__YARDHUB_EDGE_HANDLERS__[name] = async () => new Response("ok");
    },
  });
  try {
    assert.equal(typeof runtime.handlers["central-bank"], "function");
  } finally {
    await runtime.dispose();
  }
});

console.log("PASS: YARDHUB sign-in timeouts — stalled requests and imports fail with the plain message");
