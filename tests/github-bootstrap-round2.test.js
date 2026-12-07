// YARDHUB sign-in hang, round 2 — repo tests (7 Dec 2026).
// Base: main 3e9e8542 (PR #60 merged). Proves the post-connect fixes:
// the stale #authMsg text is gone (status() mirrors after the overlay
// hides), a USER list that never loads is reported by a watchdog instead
// of sitting silent, the in-browser RPC calls are bounded at 30 s with
// the same plain message as PR #60, and the built site cache-busts the
// whole sign-in chain with one version token per deploy plus a visible
// version marker on the sign-in screen.
// Run: node tests/github-bootstrap-round2.test.js (after npm run build:pages-site,
// which the dist checks below read).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { GITHUB_REQUEST_TIMEOUT_MESSAGE, GITHUB_REQUEST_TIMEOUT_MS } from "../src/infrastructure/github-data-store.js";

const root = process.cwd();
const read = (rel) => readFile(resolve(root, rel), "utf8");
const dist = resolve(root, "dist");

const WATCHDOG_MESSAGE = "USER list did not load. Tap RESET LOGIN FORM, or close and reopen the tab.";
const WATCHDOG_MS = 5000;

test("status() mirrors to #authMsg after the overlay hides", async () => {
  const bootstrap = await read("yardhub/runtime/github-bootstrap.js");
  assert.match(bootstrap, /if\(auth\)auth\.textContent=message;/, "status() writes to #authMsg unconditionally");
  assert.doesNotMatch(
    bootstrap,
    /!document\.getElementById\("yardhub-github-connect-overlay"\)\?\.hidden/,
    "the !overlay.hidden guard that left the stale \"Preparing…\" text is gone"
  );
});

test("post-connect watchdog: exact plain message, five-second delay, armed on success", async () => {
  const bootstrap = await read("yardhub/runtime/github-bootstrap.js");
  const message = bootstrap.match(/YARDHUB_USER_LIST_WATCHDOG_MESSAGE="([^"]+)"/);
  assert.ok(message, "watchdog message constant exists");
  assert.equal(message[1], WATCHDOG_MESSAGE);
  const delay = bootstrap.match(/YARDHUB_USER_LIST_WATCHDOG_MS=(\d+)/);
  assert.ok(delay, "watchdog delay constant exists");
  assert.equal(Number(delay[1]), WATCHDOG_MS, "a few seconds after connect succeeds");
  assert.match(bootstrap, /if\(!offline&&signedInMessage\)armUserListWatchdog\(signedInMessage\)/,
    "armed on the successful-connect path, with the message just written");
  assert.match(bootstrap, /auth\.textContent!==expectedStatus/,
    "fires only when nothing after connect() wrote to #authMsg (a load that started, finished or failed is never talked over)");
  assert.match(bootstrap, /Array\.from\(select\.options\|\|\[\]\)\.some\(option=>option\.value\)/,
    "fires only while the USER dropdown still has no real option");
});

test("central-bank-client call() is bounded at 30 s with the PR #60 plain message", async () => {
  const client = await read("yardhub/runtime/central-bank-client.js");
  const message = client.match(/CENTRAL_REQUEST_TIMEOUT_MESSAGE="([^"]+)"/);
  assert.ok(message, "RPC timeout message constant exists");
  assert.equal(message[1], GITHUB_REQUEST_TIMEOUT_MESSAGE, "same plain message as the data store, pinned to the canonical constant");
  const bound = client.match(/CENTRAL_REQUEST_TIMEOUT_MS=(\d+)/);
  assert.ok(bound, "RPC timeout bound constant exists");
  assert.equal(Number(bound[1]), GITHUB_REQUEST_TIMEOUT_MS, "same 30 s bound as the data store");
  assert.match(client, /Promise\.race\(\[pending,/,
    "the call is raced against the bound — the edge runtime's fetch override never looks at an AbortSignal, so a signal alone could not bound a stalled in-browser call");
  assert.match(client, /error\?\.code==="YARDHUB_REQUEST_TIMEOUT"/, "a timeout is never rebranded as an offline error");
});

test("version marker sits under the status line and is filled from the bootstrap URL", async () => {
  const entry = await read("yardhub/runtime/index.html");
  const authAt = entry.indexOf('id="authMsg"');
  const markerAt = entry.indexOf('id="yardhubVersion"');
  assert.ok(authAt !== -1 && markerAt !== -1, "both #authMsg and #yardhubVersion exist");
  assert.ok(markerAt > authAt, "the marker sits under the status line");
  assert.match(entry, /#yardhubVersion\{[^}]*font-size:10px/, "small and unobtrusive");
  const bootstrap = await read("yardhub/runtime/github-bootstrap.js");
  assert.match(bootstrap, /new URL\(import\.meta\.url\)\.searchParams\.get\("v"\)/,
    "the token comes from this module's own ?v=, so the marker always shows the bootstrap file actually running");
  assert.match(bootstrap, /marker\.textContent="Version "\+buildVersionToken/,
    "the marker shows the deployed token");
});

test("build script derives one token per deploy and versions the sign-in chain", async () => {
  const build = await read("scripts/build-yardhub-pages-site.mjs");
  assert.match(build, /git",\["rev-parse","--short","HEAD"\]/, "git HEAD short SHA is the token when the build runs from a checkout");
  assert.match(build, /build-/, "a build timestamp is the fallback when git is unavailable");
  for (const name of ["yardhub-storage-scope.js", "yardhub-boot-gate.js", "github-bootstrap.js"]) {
    assert.ok(build.includes(`"${name}"`), "script tag versioned: " + name);
  }
  for (const specifier of ["./github-edge-runtime.js", "./platform-config.js", "./platform-company.js"]) {
    assert.ok(build.includes(`"${specifier}"`), "import specifier versioned: " + specifier);
  }
  assert.match(build, /\?v="\+versionToken/, "one token is injected into every sign-in-chain URL");
  assert.match(build, /Sign-in script was not versioned/, "the build fails rather than publishing an unversioned sign-in chain");
});

test("built site carries one version token on the whole sign-in chain", async () => {
  let entry;
  try {
    entry = await readFile(resolve(dist, "index.html"), "utf8");
  } catch {
    assert.fail("dist/index.html is missing — run npm run build:pages-site first");
  }
  const headSha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const tokens = new Set();
  for (const name of ["yardhub-storage-scope.js", "yardhub-boot-gate.js", "github-bootstrap.js"]) {
    const found = entry.match(new RegExp(`src="${name.replace(".", "\\.")}\\?v=([^"]+)"`));
    assert.ok(found, "built entry versions " + name);
    tokens.add(found[1]);
  }
  const bootstrap = await readFile(resolve(dist, "github-bootstrap.js"), "utf8");
  for (const specifier of ["./github-edge-runtime.js", "./platform-config.js", "./platform-company.js"]) {
    const found = bootstrap.match(new RegExp(`"${specifier.replace(".", "\\.")}\\?v=([^"]+)"`));
    assert.ok(found, "built bootstrap versions its import " + specifier);
    tokens.add(found[1]);
  }
  const admin = await readFile(resolve(dist, "platform-admin.js"), "utf8");
  const adminToken = admin.match(/"\.\/platform-config\.js\?v=([^"]+)"/);
  assert.ok(adminToken, "built platform-admin versions its platform-config import");
  tokens.add(adminToken[1]);
  assert.equal(tokens.size, 1, "one token across the whole sign-in chain, got: " + [...tokens].join(", "));
  assert.equal([...tokens][0], headSha, "the token is this checkout's git HEAD short SHA");
  assert.match(entry, /central-bank-client\.js\?v=20261205-3/, "other scripts keep their committed ?v= values untouched");
  assert.match(entry, /id="yardhubVersion"/, "the version marker element is published in the entry");
});
