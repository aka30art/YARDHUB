import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const index = read("yardhub/runtime/index.html");
const skips = read("yardhub/runtime/skips-app.js");
const central = read("yardhub/runtime/central-bank-admin.html");
const refresh = read("yardhub/runtime/yardhub-auto-refresh.js");
const spectator = read("yardhub/services/spectator-read/index.ts");
const vehicles = read("yardhub/runtime/vehicle-management-app.js");
const pkg = read("package.json");
const readme = read("README.md");
// Drivers merge (server parity)
assert.match(index, /hasAnyDepartmentPermission\('Vehicles'\)\|\|hasAnyDepartmentPermission\('Drivers'\)/);
assert.match(index, /departments\.Drivers/);
// Bulletin opens offline read-only (no blocking alert)
assert.doesNotMatch(index, /Bulletin Board is read-only until you reconnect/);
// Preset removes confirm first
for (const label of ["REMOVE TASK", "REMOVE REASON", "REMOVE AREA"]) assert.ok(index.includes(label), label);
assert.ok(central.includes("REMOVE ITEM"));
// Silent gates now speak
assert.ok(index.includes("Only a supervisor can lock the daily operator"));
assert.ok(index.includes("Only a supervisor can open the crew switchboard"));
// SKIPS wire functions must NOT alert on open/render; body shows refusal
assert.ok(!skips.includes("if(!rights.manage){window.yardhubAlert"));
assert.ok(skips.includes("Settings need SKIP MANAGEMENT MANAGE"));
// Drivers-only role works inside VEHICLE MANAGEMENT (Vehicles+Drivers merge)
assert.match(vehicles, /perms\.Drivers/);
assert.match(vehicles, /drivers\.view===true/);
// SKIPS EDIT level can mark repaired; SAVE/REMOVE stay MANAGE
assert.match(skips, /!skipsRights\(\)\.edit&&!skipsRights\(\)\.manage/);
// P1 test wired into npm test; docs table count matches code (41)
assert.ok(pkg.includes("yardhub-p1-fixes-2026-12-19.test.js"));
assert.ok(readme.includes("41 tables"));
// Changed assets carry fresh version stamps
assert.ok(index.includes("skips-app.js?v=20261219-1"));
assert.ok(index.includes("vehicle-management-app.js?v=20261219-1"));
// Type floor: no 8/9/10px text in runtime
for (const name of readdirSync(new URL("../yardhub/runtime/", import.meta.url))) {
  if (!/\.(css|html|js)$/.test(name)) continue;
  const body = read("yardhub/runtime/" + name);
  assert.doesNotMatch(body, /font-size:\s*(8|9|10)px/, name);
}
// Adaptive poll, not 500ms hammering
assert.match(refresh, /DEFAULT_INTERVAL_MS = 5000/);
assert.match(refresh, /MAX_INTERVAL_MS = 15000/);
// Spectator rate limit
assert.match(spectator, /rateLimited/);
assert.match(spectator, /429/);
console.log("yardhub-p1-fixes-2026-12-19: all assertions passed");
