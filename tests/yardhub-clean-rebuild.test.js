import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { resolve, join, relative } from "node:path";

const root = process.cwd();
const read = path => readFile(resolve(root, path), "utf8");

async function walk(dir, out = []) {
  for (const name of await readdir(dir)) {
    const full = join(dir, name);
    if ((await stat(full)).isDirectory()) await walk(full, out); else out.push(full);
  }
  return out;
}

const runtimeFiles = (await walk(resolve(root, "yardhub/runtime")))
  .filter(path => !path.includes("/functions/") && !path.includes("/vendor/"));
const serviceFiles = await walk(resolve(root, "yardhub/services"));
const sourceFiles = [...runtimeFiles, ...serviceFiles, ...(await walk(resolve(root, "src")))];

test("no staff, user, record or preset data from DOWNTIME / DowntimeUI is shipped", async () => {
  const forbiddenNames = /\b(Jan|Mick|Gigi|Daz|Shayne)\b/i;
  const forbiddenPresets = /Feeder|Incline conveyor|Picking line'|Mick \(diesel|Magnet 1/;
  for (const file of sourceFiles) {
    if (!/\.(html|js|mjs|ts|json|css)$/.test(file)) continue;
    const text = await readFile(file, "utf8");
    assert.doesNotMatch(text, forbiddenNames, relative(root, file) + " contains a staff name from the other apps");
    assert.doesNotMatch(text, forbiddenPresets, relative(root, file) + " contains seeded area/reason presets");
  }
  const index = await read("yardhub/runtime/index.html");
  assert.match(index, /function load\(\)\{try\{return JSON\.parse\(localStorage\.getItem\(STORE\)\)\|\|\{weeks:\{\},areas:\[\],reasons:\[\],archive:\[\]\}/);
  assert.match(index, /function defaultStationConfig\(\)\{return \[\]\}/);
  assert.match(index, /state\.staffRoster:\[\]/);
});

test("no JSON data tables, staff image folders or data snapshots are committed", async () => {
  const all = await walk(resolve(root, "yardhub"));
  for (const file of all) {
    const rel = relative(root, file);
    assert.doesNotMatch(rel, /\/(database|tables|snapshots|events)\//, rel);
    assert.doesNotMatch(rel, /staff-images\.json|\/originals\//, rel);
    assert.doesNotMatch(rel, /\.(png|jpe?g|webp)$/i, rel);
  }
});

test("runtime loads nothing from external providers (only GitHub and bundled files)", async () => {
  const allowedHosts = new Set(["api.github.com", "github-native.invalid", "aka30art.github.io", "www.w3.org"]);
  for (const file of runtimeFiles) {
    if (!/\.(html|js|css)$/.test(file)) continue;
    const text = await readFile(file, "utf8");
    for (const match of text.matchAll(/https?:\/\/([a-zA-Z0-9.-]+)/g)) {
      assert.ok(allowedHosts.has(match[1]), relative(root, file) + " references external host " + match[1]);
    }
    assert.doesNotMatch(text, /cdnjs|jsdelivr|unpkg|esm\.sh|supabase\.co|googleapis|raw\.githubusercontent/, relative(root, file));
  }
  const index = await read("yardhub/runtime/index.html");
  assert.match(index, /loadPdfScript\('vendor\/jspdf\.umd\.min\.js'\)/);
  assert.match(index, /loadPdfScript\('vendor\/jspdf\.plugin\.autotable\.min\.js'\)/);
});

test("every page isolates browser storage from the other apps on the same github.io origin", async () => {
  for (const page of ["index.html", "repair-maintenance.html", "central-bank-admin.html", "plant-overview-preview.html"]) {
    const html = await read("yardhub/runtime/" + page);
    const first = html.indexOf("<script");
    assert.equal(html.indexOf('<script src="yardhub-storage-scope.js"></script>'), first, page + " must load the storage scope first");
  }
  const bootstrap = await read("yardhub/runtime/github-bootstrap.js");
  assert.match(bootstrap, /forbidden==="aka30art\/yardhub-data"/);
});

test("GitHub connection gate uses the shared YARD HUB visual tokens on every page", async () => {
  const css = await read("yardhub/runtime/yardhub-connect.css");
  for (const token of ["#07131c", "#334b5d", "#f3f6f8", "#9aafbd", "#ffc400", "#1a2d3b"]) assert.match(css, new RegExp(token, "i"));
  assert.doesNotMatch(css, /#f0c43b|#111d2c|#07111f|Arial/i);
  for (const page of ["index.html", "repair-maintenance.html", "central-bank-admin.html"]) {
    const html = await read("yardhub/runtime/" + page);
    assert.match(html, /<link rel="stylesheet" href="yardhub-connect\.css">/);
    assert.doesNotMatch(html, /id="yardhub-github-connect-style"|DOWNTIMEUI · INDEPENDENT|data-create-private/);
    assert.match(html, /class="yardhub-github-connect-wordmark"><span>YARD<\/span><strong>HUB<\/strong>/);
  }
});

test("DOWNTIME settings changes wait for the confirmed GitHub commit and roll back on failure", async () => {
  const index = await read("yardhub/runtime/index.html");
  assert.match(index, /async function commitSettingsChange\(keys,mutate\)\{[\s\S]*?await persistSettingsConfirmed\(\)[\s\S]*?restoreLocalSettingsSnapshot\(\)/);
  for (const keys of ["\\['areas'\\]", "\\['reasons'\\]", "\\['dailyTaskPresets'\\]", "\\['dailyTaskPresets','weeks'\\]", "\\['shiftSchedule'\\]", "\\['shiftPresets'\\]"]) {
    assert.match(index, new RegExp("await commitSettingsChange\\(" + keys));
  }
  const persistSettingsCalls = index.match(/persistSettings\(\)/g) || [];
  // The Day to Day daily-setup unlock (the second caller) was removed with the LOCK DAILY SETUP area.
  assert.equal(persistSettingsCalls.length, 1, "only the definition may use the unconfirmed save");
});
