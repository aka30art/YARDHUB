import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubTableClient } from "../src/infrastructure/github-table-client.js";
import { GITHUB_YARDHUB_RPC_HANDLERS } from "../src/infrastructure/github-rpc-handlers.js";
import {
  resolveYardRolePermissions, resolveYardRoleModulePermissions, resolveAccessLevel,
  YARD_ROLE_ACCESS_DEPARTMENTS,
} from "../yardhub/services/_shared/yard-role-resolver.mjs";
import { resolveYardRolePermissions as resolveSettingsApi } from "../yardhub/services/yard-hub-settings-api/_shared/yard-role-resolver.mjs";

function memoryStore(initial = {}) {
  let revision = 0;
  let tables = structuredClone(initial);
  let commits = 0;
  return {
    async readDatabase() { return { revision, tables: structuredClone(tables), manifest: { revision } }; },
    async transactDatabase({ expectedRevision, mutate }) {
      if (expectedRevision !== revision) { const error = new Error("VERSION_CONFLICT"); error.status = 409; throw error; }
      const draft = structuredClone(tables);
      const result = await mutate(draft);
      tables = draft; revision += 1; commits += 1;
      return { committed: true, revision, result, commitSha: "commit-" + commits };
    },
    getCommits() { return commits; }
  };
}

const fixedNow = () => new Date("2026-12-07T03:00:00.000Z");
const actor = { p_actor_user_id: "dev-1", p_actor_username: "DEV", p_actor_display_name: "Developer" };
const levelFlags = (lv) => ({
  can_view: lv !== "OFF",
  can_enter: ["INPUT", "EDIT", "MANAGE"].includes(lv),
  can_edit: ["EDIT", "MANAGE"].includes(lv),
  can_manage: lv === "MANAGE",
});
const row = (department, level) => ({ department, ...levelFlags(level) });
// The seven preset matrices exactly as stored today (nine rows each:
// five core + Bulletin + Skips + Booking + Vehicles, no Drivers row).
const PRESET_NINE_ROWS = {
  "Manager": [row("SCPL", "OFF"), row("R&M", "OFF"), row("Management", "MANAGE"), row("SCFL", "OFF"), row("Traffic", "OFF"), row("Bulletin", "MANAGE"), row("Skips", "MANAGE"), row("Booking", "MANAGE"), row("Vehicles", "OFF")],
  "Mechanic": [row("SCPL", "OFF"), row("R&M", "EDIT"), row("Management", "OFF"), row("SCFL", "OFF"), row("Traffic", "OFF"), row("Bulletin", "INPUT"), row("Skips", "INPUT"), row("Booking", "READ ONLY"), row("Vehicles", "OFF")],
  "Picking Line Crew": [row("SCPL", "INPUT"), row("R&M", "OFF"), row("Management", "OFF"), row("SCFL", "OFF"), row("Traffic", "OFF"), row("Bulletin", "INPUT"), row("Skips", "OFF"), row("Booking", "OFF"), row("Vehicles", "OFF")],
  "Floor Crew": [row("SCPL", "OFF"), row("R&M", "OFF"), row("Management", "OFF"), row("SCFL", "INPUT"), row("Traffic", "OFF"), row("Bulletin", "INPUT"), row("Skips", "OFF"), row("Booking", "OFF"), row("Vehicles", "OFF")],
  "Gateman": [row("SCPL", "OFF"), row("R&M", "OFF"), row("Management", "OFF"), row("SCFL", "OFF"), row("Traffic", "EDIT"), row("Bulletin", "INPUT"), row("Skips", "READ ONLY"), row("Booking", "READ ONLY"), row("Vehicles", "OFF")],
  "Main Operator": [row("SCPL", "INPUT"), row("R&M", "OFF"), row("Management", "OFF"), row("SCFL", "OFF"), row("Traffic", "OFF"), row("Bulletin", "INPUT"), row("Skips", "READ ONLY"), row("Booking", "READ ONLY"), row("Vehicles", "OFF")],
  "Driver": [row("SCPL", "OFF"), row("R&M", "OFF"), row("Management", "OFF"), row("SCFL", "OFF"), row("Traffic", "OFF"), row("Bulletin", "OFF"), row("Skips", "OFF"), row("Booking", "OFF"), row("Vehicles", "EDIT")],
};
test("resolver catalogue is exactly the ten access departments", () => {
  assert.deepEqual([...YARD_ROLE_ACCESS_DEPARTMENTS],
    ["SCPL", "R&M", "Management", "SCFL", "Traffic", "Bulletin", "Skips", "Booking", "Vehicles", "Drivers"]);
});

test("every preset matrix resolves identically with Drivers defaulting OFF", () => {
  for (const [name, rows] of Object.entries(PRESET_NINE_ROWS)) {
    const role = { id: "11111111-1111-4111-8111-111111111111", name, status: "ACTIVE" };
    const resolved = resolveYardRolePermissions(role, rows.map(r => ({ yard_role_id: role.id, ...r })));
    for (const r of rows) {
      // Main Operator SCPL reads MANAGE: the name override, not the stored INPUT.
      const expected = r.department === "SCPL" && name === "Main Operator" ? "MANAGE" : levelOf(r);
      assert.equal(resolved.departments[r.department].level, expected, name + " " + r.department);
    }
    assert.equal(resolved.departments.Drivers.level, "OFF", name + " Drivers defaults OFF");
    // The settings-api copy resolves the same role the same way.
    const twin = resolveSettingsApi(role, rows.map(r => ({ yard_role_id: role.id, ...r })));
    assert.deepEqual(twin.departments, resolved.departments, name + " resolver copies agree");
  }
  function levelOf(r) { return resolveAccessLevel({ view: r.can_view, enter: r.can_enter, edit: r.can_edit, manage: r.can_manage }); }
});

test("Drivers and Vehicles merge onto VEHICLE MANAGEMENT instead of clobbering it", () => {
  const role = { id: "22222222-2222-4222-8222-222222222222", name: "Driver", status: "ACTIVE" };
  const tenRows = [...PRESET_NINE_ROWS.Driver, row("Drivers", "OFF")].map(r => ({ yard_role_id: role.id, ...r }));
  const modules = resolveYardRoleModulePermissions(resolveYardRolePermissions(role, tenRows));
  assert.equal(modules["VEHICLE MANAGEMENT"].level, "EDIT", "Vehicles EDIT survives a Drivers OFF row");
  const driverManage = tenRows.map(r => r.department === "Drivers" ? { ...r, ...levelFlags("MANAGE") } : r);
  assert.equal(resolveYardRoleModulePermissions(resolveYardRolePermissions(role, driverManage))["VEHICLE MANAGEMENT"].level, "MANAGE");
});

test("resolver ignores unknown-department rows but still throws on non-hierarchical rows", () => {
  const role = { id: "33333333-3333-4333-8333-333333333333", name: "Manager", status: "ACTIVE" };
  const rows = [...PRESET_NINE_ROWS.Manager.map(r => ({ yard_role_id: role.id, ...r })),
    { yard_role_id: role.id, department: "RemovedDept", can_view: true, can_enter: false, can_edit: false, can_manage: false }];
  const resolved = resolveYardRolePermissions(role, rows);
  assert.equal(resolved.departments.Management.level, "MANAGE");
  assert.equal(resolved.departments.RemovedDept, undefined);
  const bad = [...PRESET_NINE_ROWS.Manager.map(r => ({ yard_role_id: role.id, ...r }))];
  bad[0] = { ...bad[0], can_view: false, can_enter: true }; // enter without view: non-hierarchical
  assert.throws(() => resolveYardRolePermissions(role, bad), /OFF, READ ONLY, INPUT, EDIT or MANAGE/);
  const missingCore = PRESET_NINE_ROWS.Manager.filter(r => r.department !== "Traffic").map(r => ({ yard_role_id: role.id, ...r }));
  assert.throws(() => resolveYardRolePermissions(role, missingCore), /Traffic/);
});

test("department seed creates ten departments and assigns homes without rewriting matrices", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  // Legacy stored roles: five core rows only, no home department yet.
  const five = (home, level) => ["SCPL", "R&M", "Management", "SCFL", "Traffic"].map(d => row(d, d === home ? level : "OFF"));
  const savedManager = await db.rpc("yard_role_save_definition", { p_role_id: "role-manager", p_expected_version: 0, p_name: "Manager", p_description: "Preset", p_status: "ACTIVE", p_permissions: five("Management", "MANAGE"), ...actor });
  assert.equal(savedManager.error, null);
  const savedDriver = await db.rpc("yard_role_save_definition", { p_role_id: "role-driver", p_expected_version: 0, p_name: "Driver", p_description: "Preset", p_status: "ACTIVE", p_permissions: [...five(null, "OFF"), row("Vehicles", "EDIT")], ...actor });
  assert.equal(savedDriver.error, null);
  const savedOff = await db.rpc("yard_role_save_definition", { p_role_id: "role-off", p_expected_version: 0, p_name: "Watcher", p_description: "All OFF", p_status: "ACTIVE", p_permissions: five(null, "OFF"), ...actor });
  assert.equal(savedOff.error, null);
  const savedCustom = await db.rpc("yard_role_save_definition", { p_role_id: "role-custom", p_expected_version: 0, p_name: "Night Supervisor", p_description: "Custom", p_status: "ACTIVE", p_permissions: five("SCPL", "EDIT").map(r => r.department === "Traffic" ? row("Traffic", "READ ONLY") : r), ...actor });
  assert.equal(savedCustom.error, null);

  const seeded = await db.rpc("yard_department_ensure_seed", { ...actor });
  assert.equal(seeded.error, null);
  assert.deepEqual(seeded.data.created, ["SCPL", "Traffic", "R&M", "Management", "SCFL", "Bulletin", "Skips", "Booking", "Vehicles", "Drivers"]);
  assert.equal(seeded.data.homesAssigned, 3, "Manager, Driver and Night Supervisor get homes; all-OFF Watcher stays UNASSIGNED");
  const snapshot = await store.readDatabase();
  const departments = snapshot.tables.yard_departments;
  assert.equal(departments.length, 10);
  assert.deepEqual(departments.map(d => d.code), ["SCPL", "Traffic", "R&M", "Management", "SCFL", "Bulletin", "Skips", "Booking", "Vehicles", "Drivers"]);
  assert.equal(departments.find(d => d.code === "Drivers").builtIn, false);
  assert.equal(departments.filter(d => d.builtIn).length, 9);
  const byId = new Map(departments.map(d => [d.id, d.code]));
  const roles = new Map(snapshot.tables.yard_roles.map(r => [r.name, r]));
  assert.equal(byId.get(roles.get("Manager").home_department_id), "Management");
  // Round 4: the stored "Driver" role is renamed in place to
  // "Machine Operator/Driver" (same id, matrix and assignments) and lives
  // under Drivers, not Vehicles.
  assert.equal(roles.has("Driver"), false, "no stored role is still named Driver after the seed");
  assert.equal(roles.get("Machine Operator/Driver").id, "role-driver", "rename keeps the role id");
  assert.equal(byId.get(roles.get("Machine Operator/Driver").home_department_id), "Drivers", "Machine Operator/Driver lives under Drivers, not Vehicles");
  assert.deepEqual(seeded.data.renamed, ["role-driver"], "seed reports the renamed role id");
  assert.equal(byId.get(roles.get("Night Supervisor").home_department_id), "SCPL", "highest level wins");
  assert.equal(roles.get("Watcher").home_department_id || null, null, "all-OFF role stays UNASSIGNED");
  // No permission row was rewritten by the seed.
  assert.equal(snapshot.tables.yard_role_department_permissions.length, 5 + 6 + 5 + 5);
  // Seeding again is a no-op.
  const reseeded = await db.rpc("yard_department_ensure_seed", { ...actor });
  assert.equal(reseeded.error, null);
  assert.deepEqual(reseeded.data.created, []);
  assert.equal(reseeded.data.homesAssigned, 0);
});

test("department save: create, duplicate name, rename keeps code, version conflict", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  const created = await db.rpc("yard_department_save", { p_expected_version: 0, p_name: "Office", p_description: "Office staff", p_code: "Office", p_status: "ACTIVE", ...actor });
  assert.equal(created.error, null);
  assert.equal(created.data.code, "Office");
  assert.equal(created.data.builtIn, false);
  assert.equal(created.data.sortOrder, 1);
  assert.equal(created.data.version, 1);
  const duplicate = await db.rpc("yard_department_save", { p_expected_version: 0, p_name: "office", p_description: "Again", p_code: "Office 2", p_status: "ACTIVE", ...actor });
  assert.ok(duplicate.error, "duplicate name (case-insensitive) is refused");
  const renamed = await db.rpc("yard_department_save", { p_department_id: created.data.id, p_expected_version: 1, p_name: "Head Office", p_description: "Office staff", p_code: "CHANGED", p_status: "ACTIVE", ...actor });
  assert.equal(renamed.error, null);
  assert.equal(renamed.data.code, "Office", "code never changes on edit");
  assert.equal(renamed.data.name, "Head Office");
  assert.equal(renamed.data.version, 2);
  const stale = await db.rpc("yard_department_save", { p_department_id: created.data.id, p_expected_version: 1, p_name: "Stale", p_description: "", p_status: "ACTIVE", ...actor });
  assert.equal(stale.error.status, 409);
});

test("department remove: built-in refused, blocked with roles/users, allowed when empty", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  await db.rpc("yard_department_ensure_seed", { ...actor });
  const snapshot0 = await store.readDatabase();
  const traffic = snapshot0.tables.yard_departments.find(d => d.code === "Traffic");
  const blockedBuiltIn = await db.rpc("yard_department_remove", { p_department_id: traffic.id, ...actor });
  assert.ok(blockedBuiltIn.error);
  assert.match(blockedBuiltIn.error.message, /cannot be removed/);

  const office = await db.rpc("yard_department_save", { p_expected_version: 0, p_name: "Office", p_description: "", p_code: "Office", p_status: "ACTIVE", ...actor });
  assert.equal(office.error, null);
  const five = ["SCPL", "R&M", "Management", "SCFL", "Traffic"].map(d => row(d, "OFF"));
  const role = await db.rpc("yard_role_save_definition", { p_role_id: "role-office", p_expected_version: 0, p_name: "Office Clerk", p_description: "", p_status: "ACTIVE", p_permissions: five, p_home_department_id: office.data.id, ...actor });
  assert.equal(role.error, null);
  assert.equal(role.data.home_department_id, office.data.id);
  const assigned = await db.rpc("yard_role_assign_user", { p_user_id: "user-1", p_staff_id: "staff-1", p_yard_role_id: "role-office", ...actor });
  assert.equal(assigned.error, null);
  const blocked = await db.rpc("yard_department_remove", { p_department_id: office.data.id, ...actor });
  assert.ok(blocked.error);
  assert.match(blocked.error.message, /Office Clerk/);
  assert.match(blocked.error.message, /1 user/);
  // Move the user away, then the role away: removal is allowed and no
  // permission row is deleted.
  const other = await db.rpc("yard_role_save_definition", { p_role_id: "role-other", p_expected_version: 0, p_name: "Other", p_description: "", p_status: "ACTIVE", p_permissions: five, ...actor });
  assert.equal(other.error, null);
  const reassigned = await db.rpc("yard_role_reassign_user", { p_user_id: "user-1", p_staff_id: "staff-1", p_yard_role_id: "role-other", p_expected_version: 1, ...actor });
  assert.equal(reassigned.error, null);
  const moved = await db.rpc("yard_role_save_definition", { p_role_id: "role-office", p_expected_version: 1, p_name: "Office Clerk", p_description: "", p_status: "ACTIVE", p_permissions: five, p_home_department_id: null, ...actor });
  assert.equal(moved.error, null);
  assert.equal(moved.data.home_department_id, null);
  const before = (await store.readDatabase()).tables.yard_role_department_permissions.length;
  const removed = await db.rpc("yard_department_remove", { p_department_id: office.data.id, ...actor });
  assert.equal(removed.error, null);
  assert.equal(removed.data.removed.name, "Office");
  const after = await store.readDatabase();
  assert.equal(after.tables.yard_departments.some(d => d.id === office.data.id), false);
  assert.equal(after.tables.yard_role_department_permissions.length, before, "no permission row deleted");
});

test("role save accepts ten rows with a home, five legacy rows, and refuses eleven", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  await db.rpc("yard_department_ensure_seed", { ...actor });
  const departments = (await store.readDatabase()).tables.yard_departments;
  const drivers = departments.find(d => d.code === "Drivers");
  const ten = [...PRESET_NINE_ROWS.Driver, row("Drivers", "OFF")];
  const saved = await db.rpc("yard_role_save_definition", { p_role_id: "role-10", p_expected_version: 0, p_name: "Driver", p_description: "", p_status: "ACTIVE", p_permissions: ten, p_home_department_id: drivers.id, ...actor });
  assert.equal(saved.error, null);
  assert.equal(saved.data.permissions.length, 10);
  assert.equal(saved.data.home_department_id, drivers.id);
  const assigned = await db.rpc("yard_role_assign_user", { p_user_id: "user-1", p_staff_id: "staff-1", p_yard_role_id: "role-10", ...actor });
  assert.equal(assigned.error, null, "a ten-row role can be assigned");
  const five = ["SCPL", "R&M", "Management", "SCFL", "Traffic"].map(d => row(d, "OFF"));
  const legacy = await db.rpc("yard_role_save_definition", { p_role_id: "role-5", p_expected_version: 0, p_name: "Legacy", p_description: "", p_status: "ACTIVE", p_permissions: five, ...actor });
  assert.equal(legacy.error, null, "a stored five-row role still saves");
  const eleven = [...ten, row("Extra", "OFF")];
  const refused = await db.rpc("yard_role_save_definition", { p_role_id: "role-11", p_expected_version: 0, p_name: "Too Many", p_description: "", p_status: "ACTIVE", p_permissions: eleven, ...actor });
  assert.ok(refused.error, "eleven rows (unknown department) are refused");
  const badHome = await db.rpc("yard_role_save_definition", { p_role_id: "role-10", p_expected_version: 1, p_name: "Driver", p_description: "", p_status: "ACTIVE", p_permissions: ten, p_home_department_id: "00000000-0000-4000-8000-000000000000", ...actor });
  assert.ok(badHome.error, "unknown home department is refused");
});

test("presets seed ten-row roles with homes once departments exist", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  await db.rpc("yard_department_ensure_seed", { ...actor });
  const presets = ["Manager", "Driver"].map(name => ({
    name, description: "Preset Worksite Role",
    homeDepartment: name === "Manager" ? "Management" : "Drivers",
    permissions: [...PRESET_NINE_ROWS[name], row("Drivers", "OFF")],
  }));
  const ensured = await db.rpc("yard_role_ensure_presets", { p_presets: presets, ...actor });
  assert.equal(ensured.error, null);
  assert.equal(ensured.data.created.length, 2);
  const snapshot = await store.readDatabase();
  assert.equal(snapshot.tables.yard_role_department_permissions.filter(r => r.yard_role_id === ensured.data.created[0].id).length, 10);
  const byId = new Map(snapshot.tables.yard_departments.map(d => [d.id, d.code]));
  const homes = new Map(snapshot.tables.yard_roles.map(r => [r.name, byId.get(r.home_department_id)]));
  assert.equal(homes.get("Manager"), "Management");
  assert.equal(homes.get("Driver"), "Drivers");
});
