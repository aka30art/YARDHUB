// The WS PILOT hub launcher must paint and stay in a fixed tile order:
// GATELOG, DOWNTIME, DAILY, R&M, Staff Management, then any extra tiles
// (HUB SETTINGS remains in the grid, hidden, after those five).
import { readFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const read = rel => readFile(path.join(root, rel), "utf8");

const index = await read("yardhub/runtime/index.html");
const gridMatch = index.match(/<section class="yard-grid" aria-label="Yard applications">([\s\S]*?)<\/section>/);
assert.ok(gridMatch, "hub launcher grid is present");
const grid = gridMatch[1];
const tiles = [...grid.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(match => {
  const attrs = match[1];
  const body = match[2];
  return {
    app: /data-app="([^"]+)"/.exec(attrs)?.[1] || "",
    id: /id="([^"]+)"/.exec(attrs)?.[1] || "",
    hidden: /\bhidden\b/.test(attrs),
    title: /<strong>(.*?)<\/strong>/.exec(body)?.[1].replace(/&amp;/g, "&") || ""
  };
});

assert.deepEqual(tiles.map(tile => tile.title), ["GATELOG", "DOWNTIME", "DAILY", "R&M", "STAFF MANAGEMENT", "HUB SETTINGS"]);
assert.deepEqual(tiles.map(tile => tile.app), ["gatelog", "downtime", "check-sheets", "repair-maintenance", "staff-management", "settings"]);
assert.deepEqual(tiles.map(tile => tile.hidden), [false, false, false, false, false, true]);
assert.equal(tiles[5].id, "yardHubSettingsBtn");
assert.match(grid, /aria-label="Open GATELOG customer and site entry management"/);
assert.doesNotMatch(grid, />\s*[1-5][\.\)]\s*</, "hub tiles must not show order numbers");

const structure = await read("yardhub/runtime/yard-hub-structure.js");
assert.match(structure, /const hubLauncherOrder=\['gatelog','downtime','check-sheets','repair-maintenance','staff-management'\];/,
  "published-menu rendering must use the canonical hub tile order");
assert.match(structure, /function hubLauncherRank\(button\)\{/);
assert.match(structure, /ranked\.sort\(\(a,b\)=>\{\s*const delta=hubLauncherRank\(a\.button\)-hubLauncherRank\(b\.button\);/,
  "renderMenu must sort tiles by the canonical order before appending");
assert.match(structure, /ranked\.forEach\(item=>grid\.append\(item\.button\)\);/);
assert.match(structure, /if\(app==='staff-management'\)\{button\.hidden=false;ordered\.push\(button\);return;\}/,
  "Staff Management stays visible and is included in the stable append order when absent from an older published menu");

// Simulate a published menu that would previously append tiles in a different
// order (and leave Staff Management unmoved) and confirm the canonical sort
// still produces the first-paint sequence, with custom tiles after the five
// and HUB SETTINGS last.
function hubLauncherRank(button, hubLauncherOrder){
  const app=String(button?.dataset?.app||'');
  const kind=String(button?.dataset?.structureKind||'');
  if(app==='settings'||kind==='hub-settings')return hubLauncherOrder.length+100;
  const key=app==='repair-maintenance'||kind==='repairs-maintenance'?'repair-maintenance':app;
  const index=hubLauncherOrder.indexOf(key);
  return index>=0?index:hubLauncherOrder.length;
}
const orderMatch = structure.match(/const hubLauncherOrder=(\[[^\]]+\]);/);
const hubLauncherOrder = new Function("return " + orderMatch[1])();
const publishedThenLeftovers = [
  { dataset: { app: "downtime", structureKind: "downtime" }, title: "DOWNTIME" },
  { dataset: { app: "check-sheets", structureKind: "check-sheets" }, title: "DAILY" },
  { dataset: { app: "repair-maintenance", structureKind: "repairs-maintenance" }, title: "R&M" },
  { dataset: { app: "settings", structureKind: "hub-settings" }, title: "HUB SETTINGS" },
  { dataset: { app: "gatelog", structureKind: "gatelog" }, title: "GATELOG" },
  { dataset: { app: "custom", structureKind: "custom" }, title: "CUSTOM" },
  { dataset: { app: "staff-management" }, title: "STAFF MANAGEMENT" }
];
const ranked = publishedThenLeftovers.map((button, index) => ({ button, index }));
ranked.sort((a, b) => {
  const delta = hubLauncherRank(a.button, hubLauncherOrder) - hubLauncherRank(b.button, hubLauncherOrder);
  return delta || a.index - b.index;
});
assert.deepEqual(ranked.map(item => item.button.title), [
  "GATELOG", "DOWNTIME", "DAILY", "R&M", "STAFF MANAGEMENT", "CUSTOM", "HUB SETTINGS"
]);

console.log("YARDHUB hub tile order tests passed.");
