import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
const read = p => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const index = read("yardhub/runtime/index.html");
const skips = read("yardhub/runtime/skips-app.js");
const central = read("yardhub/runtime/central-bank-admin.html");
const refresh = read("yardhub/runtime/yardhub-auto-refresh.js");
const spectator = read("yardhub/services/spectator-read/index.ts");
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
assert.ok(!skips.includes("if(!rights.manage)return;"));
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
