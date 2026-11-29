// Automatic refresh change check: conditional branch-head request (ETag / 304) and own-write tracking.
import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubDataStore, GitHubStoreError } from "../src/infrastructure/github-data-store.js";
import { ensureGitHubDatabaseReady } from "../src/infrastructure/github-database-bootstrap.js";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const REPO = "YARDHUB-APP-DATA", TOKEN = "head-check-token";
function memoryStorage() { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
function setup() {
  const gh = createFakeGitHubMulti();
  gh.addRepository(REPO);
  gh.addToken(TOKEN, { repos: [REPO], contents: "write" });
  const device = () => createGitHubDataStore({ owner: gh.owner, repo: REPO, branch: "main", token: TOKEN, systemId: "YARDHUB-PRIMARY", fetchImpl: gh.fetchImpl, cacheStorage: memoryStorage(), sleep: async () => {} });
  return { gh, device };
}
const refReads = gh => gh.log.filter(e => e.method === "GET" && /\/git\/ref\/heads\//.test(e.path));
const fullReads = gh => gh.log.filter(e => e.method === "GET" && /\/contents\//.test(e.path));

test("getHeadSha: an unchanged branch answers 304 and returns the known SHA without a body", async () => {
  const { gh, device } = setup();
  const a = device();
  await ensureGitHubDatabaseReady({ store: a });
  const first = await a.getHeadSha();
  assert.equal(first.notModified, false);
  assert.match(first.sha, /^commit-/);
  const before = fullReads(gh).length, refsBefore = refReads(gh).length;
  const second = await a.getHeadSha();
  assert.deepEqual(second, { sha: first.sha, notModified: true });
  assert.equal(fullReads(gh).length, before, "no data read on an unchanged branch");
  assert.equal(refReads(gh).length, refsBefore + 1, "one conditional ref request");
  const fake = gh.handle("GET", "https://api.github.com/repos/" + gh.owner + "/" + REPO + "/git/ref/heads/main", null, { authorization: "Bearer " + TOKEN, "if-none-match": '"' + first.sha + '"' });
  assert.equal(fake.status, 304); assert.equal(fake.body, "");
});

test("getHeadSha: a commit from another device is detected as a new SHA", async () => {
  const { device } = setup();
  const a = device(), b = device();
  await ensureGitHubDatabaseReady({ store: a });
  const seen = await a.getHeadSha();
  await a.getHeadSha();
  const current = await b.readDatabase();
  await b.transactDatabase({ expectedRevision: current.revision, actorId: "DEVICE-B", mutate: tables => { tables.downtime_reports = [...(tables.downtime_reports || []), { id: "r-1" }]; } });
  const next = await a.getHeadSha();
  assert.equal(next.notModified, false);
  assert.notEqual(next.sha, seen.sha);
  assert.equal(a.ownCommitParent(next.sha), null, "another device's commit is not an own commit");
});

test("own write updates the cached head and is recognised as this device's commit", async () => {
  const { device } = setup();
  const a = device();
  await ensureGitHubDatabaseReady({ store: a });
  const read = await a.readDatabase();
  assert.equal(a.cachedHeadSha(), read.headSha, "readDatabase caches the head it read");
  const written = await a.transactDatabase({ expectedRevision: read.revision, actorId: "DEVICE-A", mutate: tables => { tables.downtime_reports = [{ id: "own" }]; } });
  assert.equal(written.committed, true);
  const head = await a.getHeadSha();
  assert.equal(a.cachedHeadSha(), head.sha, "the writer's cache already holds the new head");
  assert.equal(a.ownCommitParent(head.sha), read.headSha, "own commit sits on top of what this device had");
});

test("getHeadSha: rate limits surface status and Retry-After for back-off", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ message: "API rate limit exceeded" }), { status: 429, headers: { "Retry-After": "42", "Content-Type": "application/json" } });
  const store = createGitHubDataStore({ owner: "aka30art", repo: REPO, branch: "main", token: TOKEN, systemId: "YARDHUB-PRIMARY", fetchImpl, cacheStorage: memoryStorage() });
  await assert.rejects(store.getHeadSha(), error => error instanceof GitHubStoreError && error.status === 429 && error.details.retryAfterSeconds === 42);
});
