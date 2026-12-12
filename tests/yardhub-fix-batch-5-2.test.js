// Fix batch 5.2 (12 Dec 2026): BOOK button gate + expired session pruning.
//
// 1. skips-app.js read bRights.create in six places, but its moduleRights()
//    returns {view, add, edit, manage, root, offline} — never "create" — so
//    BOOK / MARK COLLECTED never showed for anyone. The correct flag is
//    "add": moduleRights('Booking').add is !offline && (root || Booking
//    enter), exactly booking-app.js rights.create and the server's
//    canCreateBooking (BOOKING INPUT enter flag, roots always allowed).
// 2. central-bank login never deleted expired sessions, so rows accumulated
//    forever. Successful sign-in now prunes rows with expires_at <= now
//    (a session is valid only while expires_at > now), fail-open.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createGitHubTableClient } from "../src/infrastructure/github-table-client.js";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const read = rel => readFile(path.join(root, rel), "utf8");

test("SKIPS BOOK / MARK COLLECTED gate on bRights.add, never bRights.create", async () => {
  const skips = await read("yardhub/runtime/skips-app.js");
  assert.doesNotMatch(skips, /bRights\.create/, "moduleRights() never returns create");
  assert.equal((skips.match(/bRights\.add/g) || []).length, 6,
    "all six BOOK / MARK COLLECTED gates use add");
  // add means BOOKING INPUT (enter) or root, and never while offline.
  assert.match(skips, /add:!offline&&\(root\|\|row\.enter===true\)/);
  assert.match(skips, /function bookingRights\(\)\{return moduleRights\('Booking'\)\}/);

  // Same semantics in the shared booking flow and on the server, so the
  // button, the form and the server gate can never disagree.
  const booking = await read("yardhub/runtime/booking-app.js");
  assert.match(booking, /create:!offline&&\(root\|\|booking\.enter===true\)/);
  const server = await read("yardhub/services/central-bank/index.ts");
  assert.match(server, /canCreateBooking:bookingRights\.enter===true/);
  assert.match(server, /if\(action==="bookings-create"\)\{\s*\n\s*if\(!priv\.canCreateBooking\)/);
  assert.match(server, /if\(action==="bookings-mark-collected"\)\{\s*\n\s*if\(!priv\.canCreateBooking\)/);
});

test("successful login prunes expired sessions, fail-open, before inserting the new one", async () => {
  const server = await read("yardhub/services/central-bank/index.ts");
  const loginStart = server.indexOf('if(action==="login"){');
  const loginEnd = server.indexOf('if(action==="list-users"', loginStart);
  assert.ok(loginStart >= 0 && loginEnd > loginStart, "login block found");
  const login = server.slice(loginStart, loginEnd);

  const pruneAt = login.indexOf('db.from("downtime_central_sessions").delete().lte("expires_at"');
  const insertAt = login.indexOf('db.from("downtime_central_sessions").insert(');
  const pinCheckAt = login.indexOf("if(!user||!validPin)");
  assert.ok(pruneAt > pinCheckAt, "prune only after the PIN is verified");
  assert.ok(insertAt > pruneAt, "prune before the new session is inserted");
  assert.match(login, /try\{await db\.from\("downtime_central_sessions"\)\.delete\(\)\.lte\("expires_at",new Date\(\)\.toISOString\(\)\);\}catch\{/,
    "pruning is wrapped so a failure can never block sign-in");
});

test("pruning deletes expired TEST sessions and keeps active ones", async () => {
  const now = "2026-12-12T06:00:00.000Z";
  let revision = 0;
  let tables = {
    downtime_central_sessions: [
      { token_hash: "test-expired", username: "TEST", expires_at: "2026-12-11T06:00:00.000Z" },
      { token_hash: "test-boundary", username: "TEST", expires_at: now },
      { token_hash: "test-active", username: "TEST", expires_at: "2026-12-12T18:00:00.000Z" }
    ]
  };
  const store = {
    async readDatabase() {
      return { revision, tables: structuredClone(tables), manifest: { revision, tables: {} } };
    },
    async transactDatabase({ expectedRevision, mutate }) {
      assert.equal(expectedRevision, revision);
      const draft = structuredClone(tables);
      const result = await mutate(draft);
      tables = draft;
      revision += 1;
      return { committed: true, revision, result };
    }
  };
  const client = createGitHubTableClient({ store });
  const pruned = await client.from("downtime_central_sessions").delete().lte("expires_at", now);
  assert.equal(pruned.error, null);
  assert.deepEqual(tables.downtime_central_sessions.map(row => row.token_hash), ["test-active"],
    "expired and boundary sessions pruned, active session untouched");
});
