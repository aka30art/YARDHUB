// YARDHUB DEPARTMENTS round 4 — repo tests (7 Dec 2026).
// Base: main 934458da (PR #58 merged). RPC-level + resolver checks for the
// round-4 changes: tile-less Bulletin/Skips/Booking homes, the repair-homes
// step, the Driver rename, and the two driver presets. Run: node tests/yardhub-departments-round4.test.js
import test from "node:test";
import assert from "node:assert/strict";
import { createGitHubTableClient } from "../src/infrastructure/github-table-client.js";
import { GITHUB_YARDHUB_RPC_HANDLERS } from "../src/infrastructure/github-rpc-handlers.js";
import {
  resolveYardRolePermissions, resolveYardRoleModulePermissions,
} from "../yardhub/services/_shared/yard-role-resolver.mjs";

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

const fixedNow = () => new Date("2026-12-07T05:00:00.000Z");
const actor = { p_actor_user_id: "dev-1", p_actor_username: "DEV", p_actor_display_name: "Developer" };
const levelFlags = (lv) => ({
  can_view: lv !== "OFF",
  can_enter: ["INPUT", "EDIT", "MANAGE"].includes(lv),
  can_edit: ["EDIT", "MANAGE"].includes(lv),
  can_manage: lv === "MANAGE",
});
const row = (department, level) => ({ department, ...levelFlags(level) });
const five = (home, level) => ["SCPL", "R&M", "Management", "SCFL", "Traffic"].map(d => row(d, d === home ? level : "OFF"));
const ten = (overrides = {}) => ["SCPL", "R&M", "Management", "SCFL", "Traffic", "Bulletin", "Skips", "Booking", "Vehicles", "Drivers"]
  .map(d => row(d, overrides[d] || "OFF"));

test("seed renames a stored Driver in place and never homes a role to Bulletin/Skips/Booking", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  // A role whose only non-OFF row is Bulletin MANAGE: highest level, but
  // Bulletin has no tile — it must stay UNASSIGNED, not be homed there.
  const bulletinOnly = await db.rpc("yard_role_save_definition", { p_role_id: "role-bulletin", p_expected_version: 0, p_name: "Notice Editor", p_description: "", p_status: "ACTIVE", p_permissions: [...five(null, "OFF"), row("Bulletin", "MANAGE")], ...actor });
  assert.equal(bulletinOnly.error, null);
  const driver = await db.rpc("yard_role_save_definition", { p_role_id: "11111111-1111-4111-8111-111111111111", p_expected_version: 0, p_name: "Driver", p_description: "Preset", p_status: "ACTIVE", p_permissions: [...five(null, "OFF"), row("Vehicles", "EDIT")], ...actor });
  assert.equal(driver.error, null);
  const assigned = await db.rpc("yard_role_assign_user", { p_user_id: "user-1", p_staff_id: "staff-1", p_yard_role_id: "11111111-1111-4111-8111-111111111111", ...actor });
  assert.equal(assigned.error, null, "Driver assigned before the rename");
  const seeded = await db.rpc("yard_department_ensure_seed", { ...actor });
  assert.equal(seeded.error, null);
  assert.deepEqual(seeded.data.renamed, ["11111111-1111-4111-8111-111111111111"]);
  const snap = await store.readDatabase();
  const roles = new Map(snap.tables.yard_roles.map(r => [r.id, r]));
  assert.equal(roles.get("11111111-1111-4111-8111-111111111111").name, "Machine Operator/Driver", "renamed in place");
  assert.equal(roles.get("11111111-1111-4111-8111-111111111111").version, 3, "rename + home assignment bump the version, like any edit");
  assert.equal(roles.get("role-bulletin").home_department_id || null, null, "Bulletin-only role stays UNASSIGNED");
  // The rename changed the name only: matrix and assignment untouched.
  assert.equal(snap.tables.yard_role_department_permissions.filter(r => r.yard_role_id === "11111111-1111-4111-8111-111111111111").length, 6);
  assert.equal(snap.tables.yard_role_assignments.find(a => a.user_id === "user-1").yard_role_id, "11111111-1111-4111-8111-111111111111", "assignment still points at the same role id");
  const resolved = resolveYardRolePermissions(
    { id: "11111111-1111-4111-8111-111111111111", name: "Machine Operator/Driver", status: "ACTIVE" },
    snap.tables.yard_role_department_permissions.filter(r => r.yard_role_id === "11111111-1111-4111-8111-111111111111").map(r => ({ yard_role_id: r.yard_role_id, ...r })));
  assert.equal(resolved.departments.Vehicles.level, "EDIT", "renamed role keeps Vehicles EDIT");
  assert.equal(resolveYardRoleModulePermissions(resolved)["VEHICLE MANAGEMENT"].level, "EDIT");
});

test("repair-homes heals homeless and Bulletin-homed roles, then is a no-op", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  await db.rpc("yard_department_ensure_seed", { ...actor });
  const snap0 = await store.readDatabase();
  const departments = snap0.tables.yard_departments;
  const byCode = new Map(departments.map(d => [d.code, d]));
  // A role created after the seed, with no home; a role homed to Bulletin
  // by an older seed; and a stored "Driver" created after the seed.
  const homeless = await db.rpc("yard_role_save_definition", { p_role_id: "role-homeless", p_expected_version: 0, p_name: "Yard Hand", p_description: "", p_status: "ACTIVE", p_permissions: five("Traffic", "EDIT"), ...actor });
  assert.equal(homeless.error, null);
  const bulletinHomed = await db.rpc("yard_role_save_definition", { p_role_id: "role-bulletin-homed", p_expected_version: 0, p_name: "Notice Keeper", p_description: "", p_status: "ACTIVE", p_permissions: [...five("Management", "MANAGE"), row("Bulletin", "MANAGE")], p_home_department_id: byCode.get("Bulletin").id, ...actor });
  assert.equal(bulletinHomed.error, null);
  const lateDriver = await db.rpc("yard_role_save_definition", { p_role_id: "role-late-driver", p_expected_version: 0, p_name: "Driver", p_description: "", p_status: "ACTIVE", p_permissions: [...five(null, "OFF"), row("Vehicles", "EDIT")], ...actor });
  assert.equal(lateDriver.error, null);
  const repaired = await db.rpc("yard_department_repair_homes", { ...actor });
  assert.equal(repaired.error, null);
  assert.equal(repaired.data.repaired, 3, "homeless + Bulletin-homed + late Driver all get homes");
  assert.deepEqual(repaired.data.renamed, ["role-late-driver"]);
  const snap = await store.readDatabase();
  const byId = new Map(snap.tables.yard_roles.map(r => [r.id, r]));
  const homeCode = (id) => departments.find(d => d.id === byId.get(id).home_department_id)?.code;
  assert.equal(homeCode("role-homeless"), "Traffic", "highest level wins");
  assert.equal(homeCode("role-bulletin-homed"), "Management", "preset home wins over the Bulletin home");
  assert.equal(byId.get("role-late-driver").name, "Machine Operator/Driver");
  assert.equal(homeCode("role-late-driver"), "Drivers");
  const again = await db.rpc("yard_department_repair_homes", { ...actor });
  assert.equal(again.error, null);
  assert.equal(again.data.repaired, 0, "second repair is a no-op");
  assert.deepEqual(again.data.renamed, []);
});

test("repair-homes does not rename when Machine Operator/Driver already exists", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  await db.rpc("yard_department_ensure_seed", { ...actor });
  const snap0 = await store.readDatabase();
  const drivers = snap0.tables.yard_departments.find(d => d.code === "Drivers");
  const modern = await db.rpc("yard_role_save_definition", { p_role_id: "role-modern", p_expected_version: 0, p_name: "Machine Operator/Driver", p_description: "", p_status: "ACTIVE", p_permissions: ten({ Vehicles: "EDIT" }), p_home_department_id: drivers.id, ...actor });
  assert.equal(modern.error, null);
  const legacy = await db.rpc("yard_role_save_definition", { p_role_id: "role-legacy", p_expected_version: 0, p_name: "Driver", p_description: "", p_status: "ACTIVE", p_permissions: ten({ Vehicles: "EDIT" }), ...actor });
  assert.equal(legacy.error, null);
  const repaired = await db.rpc("yard_department_repair_homes", { ...actor });
  assert.equal(repaired.error, null);
  assert.deepEqual(repaired.data.renamed, [], "no rename while the new name is taken");
  const snap = await store.readDatabase();
  assert.equal(snap.tables.yard_roles.find(r => r.id === "role-legacy").name, "Driver", "legacy role keeps its name");
  assert.equal(snap.tables.yard_roles.find(r => r.id === "role-legacy").home_department_id, drivers.id, "but still gets its Drivers home");
});

test("two driver presets: Machine Operator/Driver assignable, Wagon/Lorry/RoRo Driver DRAFT and unassignable", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  await db.rpc("yard_department_ensure_seed", { ...actor });
  // The presets exactly as yard-hub-settings-api sends them.
  const presets = [
    { name: "Machine Operator/Driver", description: "Preset Worksite Role · Drivers", homeDepartment: "Drivers", permissions: ten({ Vehicles: "EDIT" }) },
    { name: "Wagon/Lorry/RoRo Driver", description: "Preset Worksite Role · Drivers — display only until DAILY", homeDepartment: "Drivers", status: "DRAFT", permissions: ten() },
  ];
  const ensured = await db.rpc("yard_role_ensure_presets", { p_presets: presets, ...actor });
  assert.equal(ensured.error, null);
  assert.equal(ensured.data.created.length, 2);
  const snap = await store.readDatabase();
  const byName = new Map(snap.tables.yard_roles.map(r => [r.name, r]));
  const machine = byName.get("Machine Operator/Driver");
  const wagon = byName.get("Wagon/Lorry/RoRo Driver");
  assert.equal(machine.status, "ACTIVE");
  assert.equal(wagon.status, "DRAFT", "wagon driver is display only");
  const drivers = snap.tables.yard_departments.find(d => d.code === "Drivers");
  assert.equal(machine.home_department_id, drivers.id);
  assert.equal(wagon.home_department_id, drivers.id, "both driver roles live under Drivers");
  // The wagon role resolves to all OFF, and cannot be assigned (DRAFT).
  const wagonResolved = resolveYardRolePermissions(
    { id: wagon.id, name: wagon.name, status: "ACTIVE" },
    snap.tables.yard_role_department_permissions.filter(r => r.yard_role_id === wagon.id).map(r => ({ yard_role_id: r.yard_role_id, ...r })));
  for (const level of Object.values(wagonResolved.departments)) assert.equal(level.level, "OFF");
  const machineResolved = resolveYardRolePermissions(
    { id: machine.id, name: machine.name, status: "ACTIVE" },
    snap.tables.yard_role_department_permissions.filter(r => r.yard_role_id === machine.id).map(r => ({ yard_role_id: r.yard_role_id, ...r })));
  assert.equal(machineResolved.departments.Vehicles.level, "EDIT", "machine driver keeps Vehicles EDIT");
  assert.equal(resolveYardRoleModulePermissions(machineResolved)["VEHICLE MANAGEMENT"].level, "EDIT");
  const wagonAssign = await db.rpc("yard_role_assign_user", { p_user_id: "user-9", p_staff_id: "staff-9", p_yard_role_id: wagon.id, ...actor });
  assert.ok(wagonAssign.error, "DRAFT wagon role cannot be assigned");
  assert.match(wagonAssign.error.message, /missing or inactive/);
  const machineAssign = await db.rpc("yard_role_assign_user", { p_user_id: "user-9", p_staff_id: "staff-9", p_yard_role_id: machine.id, ...actor });
  assert.equal(machineAssign.error, null, "machine driver assigns normally");
  // Presets run again: neither preset is recreated.
  const again = await db.rpc("yard_role_ensure_presets", { p_presets: presets, ...actor });
  assert.equal(again.error, null);
  assert.deepEqual(again.data.created, []);
});

test("ten-row role save still stores, and a role homed to a tile-less department can be saved", async () => {
  const store = memoryStore();
  const db = createGitHubTableClient({ store, rpcHandlers: GITHUB_YARDHUB_RPC_HANDLERS, now: fixedNow });
  await db.rpc("yard_department_ensure_seed", { ...actor });
  const departments = (await store.readDatabase()).tables.yard_departments;
  const bulletin = departments.find(d => d.code === "Bulletin");
  const saved = await db.rpc("yard_role_save_definition", { p_role_id: "role-10", p_expected_version: 0, p_name: "Notice Editor", p_description: "", p_status: "ACTIVE", p_permissions: ten({ Bulletin: "MANAGE" }), p_home_department_id: bulletin.id, ...actor });
  assert.equal(saved.error, null, "a Bulletin home is still storable");
  assert.equal(saved.data.permissions.length, 10, "role save sends ten rows");
  const repaired = await db.rpc("yard_department_repair_homes", { ...actor });
  assert.equal(repaired.data.repaired, 0, "repair cannot invent a home: Bulletin MANAGE is its only level, and Bulletin has no tile");
  const snap = await store.readDatabase();
  assert.equal(snap.tables.yard_roles.find(r => r.id === "role-10").home_department_id, bulletin.id, "it keeps its Bulletin home and renders under UNASSIGNED until an admin moves it");
});
