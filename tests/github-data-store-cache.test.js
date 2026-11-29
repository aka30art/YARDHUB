// In-memory database snapshot of the GitHub data store: shared reads, HEAD reuse, incremental
// table refresh and invalidation by this device's own commits. In-memory fake GitHub only.
import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubDataStore } from "../src/infrastructure/github-data-store.js";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const REPO = "YARDHUB-CACHE-TEST", TOKEN = "cache-token";
const BANK = "database/yardhub-primary/tables/downtime_central_bank.json";

async function setup({ headReuseMs = 0 } = {}) {
  const gh = createFakeGitHubMulti();
  gh.addRepository(REPO);
  gh.addToken(TOKEN, { repos: [REPO], contents: "write" });
  let time = 1000;
  const writes = [];
  const storage = { data: new Map(), getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }, setItem(k, v) { writes.push(k); this.data.set(k, v); }, removeItem(k) { this.data.delete(k); } };
  const make = () => createGitHubDataStore({ owner: "aka30art", repo: REPO, branch: "main", token: TOKEN, systemId: "YARDHUB-PRIMARY", fetchImpl: gh.fetchImpl, cacheStorage: storage, headReuseMs, clock: () => time });
  const store = make();
  await store.transactDatabase({ expectedRevision: 0, actorId: "test", mutate(tables) {
    tables.downtime_central_bank = [{ id: 1, payload: { users: [{ username: "JAN" }], appData: { areas: ["A"] } } }];
    tables.gatelog_customers = [{ id: "c1", customer_name: "First" }];
    tables.gatelog_visits = [];
  } });
  return { gh, store, make, storage, writes, tick: ms => { time += ms; } };
}
const reads = (gh, from) => gh.log.slice(from).map(e => e.method + " " + decodeURIComponent(e.path).replace(/^\/repos\/aka30art\/[^/]+/, ""));
const tableReads = list => list.filter(r => /^GET \/contents\/database\/yardhub-primary\/tables\/.+\.json$/.test(r));
function remotePut(gh, path, mutate) {
  const url = "https://api.github.com/repos/aka30art/" + REPO + "/contents/" + path, headers = { authorization: "Bearer " + TOKEN };
  const current = JSON.parse(gh.handle("GET", url, null, headers).body);
  const doc = JSON.parse(Buffer.from(current.content, "base64").toString("utf8"));
  mutate(doc);
  const put = gh.handle("PUT", url, { message: "other device", sha: current.sha, content: Buffer.from(JSON.stringify(doc)).toString("base64") }, headers);
  assert.ok(put.status === 200, put.body);
}

test("unchanged HEAD: a second read downloads no manifest or table again", async () => {
  const { gh, make } = await setup();
  const store = make(); // a fresh device
  const first = await store.readDatabase();
  assert.equal(first.tables.gatelog_customers[0].customer_name, "First");
  const mark = gh.log.length;
  const second = await store.readDatabase();
  assert.deepEqual(second.tables, first.tables);
  assert.deepEqual(reads(gh, mark), ["GET /git/ref/heads/main"], "only the branch HEAD is checked");
});

test("HEAD reuse window: a burst of reads costs no GitHub request; expireHead() asks again", async () => {
  const { gh, make, tick } = await setup({ headReuseMs: 1000 });
  const store = make();
  await store.readDatabase();
  const mark = gh.log.length;
  for (let i = 0; i < 5; i++) await store.readDatabase();
  assert.deepEqual(reads(gh, mark), [], "reads inside the window reuse the snapshot");
  tick(1500);
  await store.readDatabase();
  assert.deepEqual(reads(gh, mark), ["GET /git/ref/heads/main"], "after the window the HEAD is read again");
  store.expireHead();
  await store.readDatabase();
  assert.equal(reads(gh, mark).filter(r => r === "GET /git/ref/heads/main").length, 2, "expireHead forces a HEAD read");
});

test("single flight: overlapping reads share one database download", async () => {
  const { gh, make } = await setup();
  const store = make();
  const mark = gh.log.length;
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => store.readDatabase()));
  const list = reads(gh, mark);
  assert.equal(list.filter(r => /manifest\.json$/.test(r)).length, 1, "one manifest read");
  assert.equal(tableReads(list).length, 3, "each table read once");
  assert.equal(list.filter(r => r === "GET /git/ref/heads/main").length, 1, "one HEAD read");
  for (const result of results) assert.equal(result.tables.gatelog_customers[0].customer_name, "First");
  results[0].tables.gatelog_customers[0].customer_name = "Mutated by a caller";
  assert.equal(results[1].tables.gatelog_customers[0].customer_name, "First", "callers get independent copies");
  assert.equal((await store.readDatabase()).tables.gatelog_customers[0].customer_name, "First", "the snapshot is never changed by a caller");
});

test("unchanged HEAD does not rewrite the device cache", async () => {
  const { make, writes } = await setup();
  const store = make();
  await store.readDatabase();
  const count = writes.length;
  await store.readDatabase(); await store.readDatabase();
  assert.equal(writes.length, count, "no localStorage write for the same HEAD");
});

test("another device's commit: new HEAD returns new data and downloads only the changed table", async () => {
  const { gh, make } = await setup();
  const store = make();
  await store.readDatabase();
  // Written directly (no manifest version bump): detected by the file's Git blob SHA.
  remotePut(gh, BANK, doc => { doc.rows[0].payload.appData.areas = ["REMOTE"]; });
  const mark = gh.log.length;
  const next = await store.readDatabase();
  assert.deepEqual(next.tables.downtime_central_bank[0].payload.appData.areas, ["REMOTE"]);
  assert.equal(next.tables.gatelog_customers[0].customer_name, "First");
  const list = reads(gh, mark);
  assert.deepEqual(tableReads(list), ["GET /contents/database/yardhub-primary/tables/downtime_central_bank.json"], "only the changed table: " + list.join(", "));
  assert.equal(next.headSha, gh.repos.get("aka30art/" + REPO.toLowerCase()).refs.get("heads/main"));
  assert.equal(store.cachedHeadSha(), next.headSha, "device cache follows the new HEAD");
});

test("automatic-refresh HEAD check feeds reads: a remote commit seen by getHeadSha is read at once", async () => {
  const { gh, make } = await setup({ headReuseMs: 1000 });
  const store = make();
  await store.getHeadSha();
  await store.readDatabase();
  remotePut(gh, BANK, doc => { doc.rows[0].payload.appData.areas = ["SEEN BY CHECK"]; });
  const head = await store.getHeadSha();
  assert.equal(head.notModified, false);
  const next = await store.readDatabase();
  assert.deepEqual(next.tables.downtime_central_bank[0].payload.appData.areas, ["SEEN BY CHECK"], "inside the reuse window the new HEAD from the check is used");
  assert.equal(next.headSha, head.sha);
  const unchanged = await store.getHeadSha();
  assert.equal(unchanged.notModified, true);
  assert.equal(unchanged.sha, head.sha);
});

test("own commit invalidates the snapshot with the commit SHA (no re-download)", async () => {
  const { gh, make } = await setup({ headReuseMs: 1000 });
  const store = make();
  const before = await store.readDatabase();
  const result = await store.transactDatabase({ expectedRevision: before.revision, actorId: "device", mutate(tables) { tables.gatelog_customers.push({ id: "c2", customer_name: "Second" }); } });
  assert.equal(result.committed, true);
  const mark = gh.log.length;
  const after = await store.readDatabase();
  assert.equal(after.headSha, result.commitSha, "reads continue from this device's commit");
  assert.equal(after.revision, result.revision);
  assert.deepEqual(after.tables.gatelog_customers.map(c => c.id), ["c1", "c2"]);
  assert.deepEqual(reads(gh, mark), [], "no GitHub download needed for the device's own write");
  assert.equal(store.cachedHeadSha(), result.commitSha);
  // A different device sees it through GitHub.
  const other = make();
  assert.deepEqual((await other.readDatabase()).tables.gatelog_customers.map(c => c.id), ["c1", "c2"]);
});

test("writes always read the HEAD fresh: a stale revision is rejected even inside the reuse window", async () => {
  const { gh, make } = await setup({ headReuseMs: 60000 });
  const deviceA = make(), deviceB = make();
  const a = await deviceA.readDatabase();
  await deviceB.readDatabase();
  await deviceB.transactDatabase({ expectedRevision: a.revision, actorId: "B", mutate(tables) { tables.gatelog_visits.push({ id: "v1" }); } });
  const mark = gh.log.length;
  await assert.rejects(deviceA.transactDatabase({ expectedRevision: a.revision, actorId: "A", mutate(tables) { tables.gatelog_visits.push({ id: "stale" }); } }), error => error.status === 409);
  assert.ok(reads(gh, mark).includes("GET /git/ref/heads/main"), "the write asked GitHub for the HEAD");
  const fresh = await deviceA.readDatabase();
  assert.deepEqual(fresh.tables.gatelog_visits.map(v => v.id), ["v1"], "after the rejected write the device reads B's commit");
});

test("readTable uses the snapshot for the same HEAD", async () => {
  const { gh, make } = await setup({ headReuseMs: 1000 });
  const store = make();
  await store.readDatabase();
  const mark = gh.log.length;
  const rows = await store.readTable("gatelog_customers");
  assert.equal(rows[0].customer_name, "First");
  assert.deepEqual(reads(gh, mark), []);
});
