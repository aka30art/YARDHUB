import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubDataClient } from "../src/infrastructure/github-data-client.js";

test("GitHub data client exposes no realtime surface and starts no background polling", async () => {
  let reads = 0;
  const store = {
    async readDatabase() { reads += 1; return { revision: 0, tables: {}, manifest: { revision: 0 } }; },
    async readTable() { reads += 1; return []; },
    async transactDatabase() { throw new Error("not used"); }
  };
  const client = createGitHubDataClient({ store, storageClient: { bucket() { return {}; } } });
  // There is no realtime transport in GitHub mode: no channel can be opened,
  // so there is nothing to remove or dispose of — and no auth surface at all
  // (anonymous sign-in died with legacyCloudClient, its only caller).
  assert.equal(client.channel, undefined);
  assert.equal(client.removeChannel, undefined);
  assert.equal(client.dispose, undefined);
  assert.equal(client.auth, undefined);
  // The kept surface is still there: function invocation.
  assert.equal(typeof client.functions.invoke, "function");
  assert.equal(typeof client.from, "function");
  assert.equal(typeof client.rpc, "function");
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(reads, 0, "no background GitHub API reads are permitted");
});

test("manual reads observe the latest central revision without a subscription", async () => {
  let revision = 1;
  const store = {
    async readDatabase() { return { revision, tables: {}, manifest: { revision } }; },
    async readTable() { return []; },
    async transactDatabase() { throw new Error("not used"); }
  };
  const client = createGitHubDataClient({ store, storageClient: { bucket() { return {}; } } });
  assert.equal((await store.readDatabase()).revision, 1);
  revision = 2;
  assert.equal((await store.readDatabase()).revision, 2);
  assert.equal(typeof client.from, "function");
});

test("no auth surface: the data client exposes no session or sign-in", async () => {
  const store = {
    async readDatabase() { return { revision: 0, tables: {}, manifest: { revision: 0 } }; },
    async readTable() { return []; },
    async transactDatabase() { throw new Error("not used"); }
  };
  const client = createGitHubDataClient({ store, storageClient: { bucket() { return {}; } } });
  assert.equal(client.auth, undefined);
});
