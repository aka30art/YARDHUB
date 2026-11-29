// The reserved check-sheets department is displayed as DAILY everywhere a user can see or hear it,
// while every identifier (ids, routes, data-app, kinds, permission keys, event types) stays unchanged.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const root = path.resolve(new URL("..", import.meta.url).pathname);
async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", "functions", "vendor", ".git"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full));
    else if (/\.(html|js|mjs|ts|css|json)$/.test(entry.name)) out.push(full);
  }
  return out;
}
const files = [...await walk(path.join(root, "yardhub")), ...await walk(path.join(root, "src"))];
// Display strings only: upper/title-case words. Identifiers such as checkSheets, check-sheets,
// dept-checksheets, yardCheckSheetsStatus and CHECKSHEET_SAVED do not match.
const displayName = /\bCHECK ?SHEETS?\b|\bCheck ?Sheets?\b/;
const hits = [];
for (const file of files) {
  const text = await readFile(file, "utf8");
  text.split("\n").forEach((line, i) => { if (displayName.test(line)) hits.push(path.relative(root, file) + ":" + (i + 1)); });
}
assert.deepEqual(hits, [], "User-visible CHECK SHEETS text returned: " + hits.join(", "));

const read = rel => readFile(path.join(root, rel), "utf8");
const index = await read("yardhub/runtime/index.html");
assert.match(index, /data-app="check-sheets"[^>]*aria-describedby="yardCheckSheetsStatus"/, "launcher tile keeps data-app and status id");
assert.match(index, /<strong>DAILY<\/strong><small>INSPECTIONS &amp; COMPLIANCE<\/small><span class="yard-tile-status" id="yardCheckSheetsStatus">COMING LATER<\/span>/);
const bank = await read("yardhub/runtime/central-bank-admin.html");
assert.match(bank, /data-section="dept-checksheets"><span class="cdb-dept-mark">CS<\/span><span class="cdb-dept-copy"><strong>DAILY<\/strong>/);
assert.match(bank, /id="view-dept-checksheets"/);
assert.match(bank, /DEPARTMENT CONTROLS \/ DAILY<\/div><h1>DAILY<\/h1>/);
assert.match(bank, /\{id:"check-sheets",route:"dept-checksheets",mark:"CS",title:"DAILY",description:"INSPECTIONS & COMPLIANCE"/);
assert.match(bank, /\["check-sheets","DAILY","dept-checksheets"\]/);
assert.match(bank, /\{id:"check-sheets",kind:"check-sheets",title:"DAILY",description:"INSPECTIONS & COMPLIANCE",enabled:true,order:2,protected:false,submenus:\[\]\}/);
assert.match(bank, /"check-sheets":\{moduleAvailable:false,defaultLandingPage:"dept-checksheets"/);
assert.match(bank, /"dept-checksheets"/);
const service = await read("yardhub/services/central-config-admin/index.ts");
assert.match(service, /\{ id: "check-sheets", route: "dept-checksheets", mark: "CS", title: "DAILY", description: "INSPECTIONS & COMPLIANCE", categoryId: "operations", enabled: true, order: 2, status: "RESERVED MODULE"/);
assert.match(service, /\{ id: "check-sheets", kind: "check-sheets", title: "DAILY", description: "INSPECTIONS & COMPLIANCE", enabled: true, order: 2, protected: false/);
assert.match(service, /"check-sheets": "dept-checksheets"/);
const settings = await read("yardhub/runtime/yard-hub-settings.js");
assert.match(settings, /\{key:'checkSheets',label:'DAILY'\}/, "permission key stays checkSheets");
assert.match(settings, /checkSheets:'NONE'/);
assert.match(await read("yardhub/services/yard-hub-settings-api/index.ts"), /const keys = \["floor", "checkSheets", "repairMaintenance", "repairMaintenanceMachinery"\];/);
assert.match(await read("src/infrastructure/github-database-bootstrap.js"), /checkSheets: "NONE"/);
assert.match(await read("tests/github-data-store.test.js"), /eventType: "CHECKSHEET_SAVED"/, "event type unchanged");

// Launcher mapping is display only and limited to the reserved department's old default title.
const structure = await read("yardhub/runtime/yard-hub-structure.js");
assert.match(structure, /'check-sheets':'check-sheets'/);
const fnSource = structure.match(/function launcherTitle\(kind,title\)\{[^\n]*\}/)[0];
const launcherTitle = new Function(fnSource + "; return launcherTitle;")();
assert.equal(launcherTitle("check-sheets", "CHECK SHEETS"), "DAILY");
assert.equal(launcherTitle("check-sheets", "Check sheets"), "DAILY");
assert.equal(launcherTitle("check-sheets", "CHECKSHEETS"), "DAILY");
assert.equal(launcherTitle("check-sheets", "INSPECTIONS"), "INSPECTIONS", "a custom title chosen by DEV is shown as saved");
assert.equal(launcherTitle("custom", "CHECK SHEETS"), "CHECK SHEETS", "other departments are never renamed");
assert.equal(launcherTitle("downtime", "DOWNTIME"), "DOWNTIME");
assert.match(structure, /button\.setAttribute\('aria-label','Open '\+displayTitle\+' department'\);/);
assert.match(structure, /tileCopy\(button,displayTitle,entry\.description,status\);/);
assert.match(structure, /button\.dataset\.structureId=entry\.id;\n\s*button\.dataset\.structureKind=kind;/, "structure ids/kinds unchanged");
console.log("YARDHUB DAILY rename tests passed (display strings only; ids, routes, keys and event types unchanged).");
