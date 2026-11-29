import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  activatePendingUserStaffProvisioning, buildPendingUserStaffProvisioning, buildUserStaffRemoval, isAssignableScplStation
} from "../yardhub/services/_shared/user-staff-identity.mjs";
import { createGitHubTableClient } from "../src/infrastructure/github-table-client.js";
import { GITHUB_YARDHUB_RPC_HANDLERS } from "../src/infrastructure/github-rpc-handlers.js";

const DEV = { userId: randomUUID(), username: "DEV", displayName: "DEV" };
const hex = n => "a".repeat(n);
const baseBank = () => ({
  users: [{ userId: DEV.userId, username: "DEV", displayName: "DEV", tier: "OWNER", enabled: true }],
  staff: { roster: [], profiles: {} },
  appData: { operatorProfiles: {}, staffRoster: [], stationConfig: [] },
});
function provision(bank, username, displayName, roleId = randomUUID()) {
  const userId = randomUUID(), staffId = randomUUID();
  const started = buildPendingUserStaffProvisioning(bank, {
    userFields: { username, displayName },
    staffFields: { department: "Management", onSiteRole: "Manager", station: "", stationLocked: false, onSite: true },
    idempotencyKey: randomUUID(), userId, staffId, requestedYardRoleId: roleId,
    requestFingerprint: hex(64), pinSalt: hex(32), pinHash: hex(64),
    actorUserId: DEV.userId, actorUsername: "DEV", actorDisplayName: "DEV",
  });
  return { ...started, userId, staffId, roleId };
}
const assignment = p => ({ userId: p.userId, staffId: p.staffId, yardRoleId: p.roleId, status: "ACTIVE", version: 1, verifiedAt: new Date().toISOString() });

test("activation accepts the pending STAFF's own compatibility copy (DOWNTIME settings save mirror)", () => {
  const p = provision(baseBank(), "ola", "Ola");
  const mirrored = structuredClone(p.payload);
  mirrored.appData.operatorProfiles.Ola = structuredClone(mirrored.staff.profiles.Ola);
  const activated = activatePendingUserStaffProvisioning(mirrored, assignment(p), DEV);
  assert.equal(activated.user.status, "ACTIVE");
  assert.equal(activated.payload.appData.operatorProfiles.Ola.status, "ACTIVE");
  assert.deepEqual(activated.payload.staff.roster, ["Ola"]);
});

test("activation still rejects a different STAFF holding the name, with the already-exists message", () => {
  const p = provision(baseBank(), "ola", "Ola");
  for (const mutate of [
    b => { b.appData.operatorProfiles.ola = { staffId: randomUUID(), status: "ACTIVE" }; },
    b => { b.staff.roster.push("OLA"); },
    b => { b.appData.staffRoster.push("Ola"); },
    b => { b.appData.operatorProfiles.Ola = { ...b.staff.profiles.Ola, linkedUserId: randomUUID() }; },
  ]) {
    const bank = structuredClone(p.payload); mutate(bank);
    assert.throws(() => activatePendingUserStaffProvisioning(bank, assignment(p), DEV), /STAFF display name already exists/);
  }
});

test("starting provisioning still rejects a display name already used by STAFF", () => {
  const bank = baseBank(); bank.staff.profiles.Jan = { name: "Jan", status: "ACTIVE" }; bank.staff.roster.push("Jan");
  assert.throws(() => provision(bank, "jan2", "jan"), /STAFF display name already exists/);
});

test("Stations 1-6 are assignable by fixed ID or by Station Manager name", () => {
  assert.equal(isAssignableScplStation({ id: "station-3", name: "Wood line", active: true }), true);
  assert.equal(isAssignableScplStation({ id: "station-1764400000000-2", name: "Station 3", active: true }), true);
  assert.equal(isAssignableScplStation({ id: "station-1764400000000-6", name: "Station 7", active: true }), false);
  assert.equal(isAssignableScplStation({ id: "station-1764400000000-2", name: "Station 3", active: false }), false);
});

test("permanent removal: confirmation, DEV and self are refused", () => {
  const p = provision(baseBank(), "ola", "Ola");
  const base = { userId: p.userId, username: "ola", confirmation: "ola", actor: DEV, devUserId: DEV.userId };
  assert.throws(() => buildUserStaffRemoval(p.payload, { ...base, confirmation: "" }), /Type the username ola exactly/);
  assert.throws(() => buildUserStaffRemoval(p.payload, { ...base, confirmation: "OLA" }), /Type the username ola exactly/);
  assert.throws(() => buildUserStaffRemoval(p.payload, { ...base, userId: DEV.userId, username: "DEV", confirmation: "DEV" }), /DEV root account cannot be removed/);
  const other = { userId: p.userId, username: "ola", displayName: "Ola" };
  assert.throws(() => buildUserStaffRemoval(p.payload, { ...base, actor: other }), /signed in with/);
  assert.throws(() => buildUserStaffRemoval(p.payload, { ...base, rootsActive: true }), /ROOTS/);
});

test("permanent removal deletes a never-activated STAFF pair and archives an active STAFF", () => {
  const pending = provision(baseBank(), "kim", "Kim");
  const removedPending = buildUserStaffRemoval(pending.payload, { userId: pending.userId, username: "kim", confirmation: "kim", actor: DEV, devUserId: DEV.userId });
  assert.equal(removedPending.staffOutcome, "DELETED_PENDING_PAIR");
  assert.equal(removedPending.payload.users.some(u => u.username === "kim"), false);
  assert.equal(Object.hasOwn(removedPending.payload.staff.profiles, "Kim"), false);
  assert.deepEqual(removedPending.payload.identityProvisioningReceipts, {});

  const p = provision(baseBank(), "jan", "Jan");
  const active = activatePendingUserStaffProvisioning(p.payload, assignment(p), DEV).payload;
  const removed = buildUserStaffRemoval(active, { userId: p.userId, username: "jan", confirmation: "jan", actor: DEV, devUserId: DEV.userId });
  assert.equal(removed.staffOutcome, "ARCHIVED_UNLINKED");
  assert.equal(removed.payload.staff.profiles.Jan.status, "ARCHIVED");
  assert.equal(removed.payload.staff.profiles.Jan.staffId, p.staffId, "STAFF ID kept for history");
  assert.equal(removed.payload.staff.profiles.Jan.linkedUserId, undefined);
  assert.equal(removed.payload.appData.operatorProfiles.Jan.status, "ARCHIVED");
  assert.deepEqual(removed.payload.staff.roster, ["Jan"]);
  assert.throws(() => buildUserStaffRemoval(removed.payload, { userId: p.userId, username: "jan", confirmation: "jan", actor: DEV }), /not found/);
});

function memoryStore(initial = {}) {
  let revision = 0, tables = structuredClone(initial);
  return {
    async readDatabase() { return { revision, tables: structuredClone(tables), manifest: { revision } }; },
    async transactDatabase({ expectedRevision, mutate }) {
      if (expectedRevision !== revision) { const error = new Error("VERSION_CONFLICT"); error.status = 409; throw error; }
      const draft = structuredClone(tables); const result = await mutate(draft); tables = draft; revision += 1;
      return { committed: true, revision, result };
    },
  };
}

test("RPC removes the USER, revokes sessions and the role assignment with compare-and-swap", async () => {
  const p = provision(baseBank(), "jan", "Jan");
  const active = activatePendingUserStaffProvisioning(p.payload, assignment(p), DEV).payload;
  const removal = buildUserStaffRemoval(active, { userId: p.userId, username: "jan", confirmation: "jan", actor: DEV, devUserId: DEV.userId });
  const store = memoryStore({
    downtime_central_bank: [{ id: 1, version: 7, payload: active }],
    downtime_roots_bootstrap: [{ singleton: true, user_id: DEV.userId }],
    downtime_central_sessions: [{ token_hash: "a", username: "jan", expires_at: "2099-01-01T00:00:00Z" }, { token_hash: "b", username: "DEV", expires_at: "2099-01-01T00:00:00Z" }],
    yard_role_assignments: [{ id: "x", user_id: p.userId, staff_id: p.staffId, yard_role_id: p.roleId, status: "ACTIVE", version: 1 }],
    yard_hub_tier_config: [{ id: 1, version: 1, payload: { userTiers: { jan: "USER", DEV: "OWNER" } } }],
  });
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS });
  const args = { p_expected_version: 7, p_payload: removal.payload, p_user_id: p.userId, p_username: "jan", p_actor_user_id: DEV.userId, p_actor_username: "DEV", p_actor_display_name: "DEV", p_details: removal.auditEvent };
  const stale = await db.rpc("downtime_user_staff_remove", { ...args, p_expected_version: 6 });
  assert.ok(stale.error, "stale version refused");
  const result = await db.rpc("downtime_user_staff_remove", args);
  assert.equal(result.error, null);
  assert.equal(result.data.revokedSessions, 1);
  assert.equal(result.data.revokedRoleAssignments, 1);
  const { tables } = await store.readDatabase();
  assert.equal(tables.downtime_central_bank[0].version, 8);
  assert.deepEqual(tables.downtime_central_sessions.map(x => x.username), ["DEV"]);
  assert.equal(tables.yard_role_assignments[0].status, "REVOKED");
  assert.deepEqual(tables.yard_hub_tier_config[0].payload.userTiers, { DEV: "OWNER" });
  assert.equal(tables.downtime_central_audit.at(-1).action, "USER_PERMANENTLY_REMOVED");
  const devAttempt = await db.rpc("downtime_user_staff_remove", { ...args, p_expected_version: 8, p_user_id: DEV.userId });
  assert.match(String(devAttempt.error?.message), /DEV root account cannot be removed/);
});

test("preset Worksite Roles are created once by name and existing roles are untouched", async () => {
  const existingId = randomUUID();
  const store = memoryStore({ yard_roles: [{ id: existingId, name: "manager", status: "DRAFT", version: 3 }], yard_role_department_permissions: [] });
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS });
  const deps = ["SCPL", "R&M", "Management", "SCFL", "Traffic"];
  const preset = (name, home) => ({ name, description: "", permissions: deps.map(department => ({ department, can_view: department === home, can_enter: department === home, can_edit: false, can_manage: false })) });
  const args = { p_presets: [preset("Manager", "Management"), preset("Gateman", "Traffic")], p_actor_user_id: DEV.userId, p_actor_username: "DEV", p_actor_display_name: "DEV" };
  const first = await db.rpc("yard_role_ensure_presets", args);
  assert.deepEqual(first.data.created.map(x => x.name), ["Gateman"]);
  const again = await db.rpc("yard_role_ensure_presets", args);
  assert.deepEqual(again.data.created, []);
  const { tables } = await store.readDatabase();
  assert.equal(tables.yard_roles.length, 2);
  assert.deepEqual(tables.yard_roles.find(r => r.id === existingId), { id: existingId, name: "manager", status: "DRAFT", version: 3 });
  assert.equal(tables.yard_role_department_permissions.length, 5);
});
