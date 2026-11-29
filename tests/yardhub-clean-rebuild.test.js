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
    // The only committed images are the WS PILOT app icons (favicon / home-screen sizes).
    if (/^yardhub\/runtime\/assets\/brand\/(favicon-16|favicon-32|apple-touch-icon|icon-192|icon-512)\.png$/.test(rel.split("\\").join("/"))) continue;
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

test("R&M starts with the same WS PILOT splash as the app, decided before the first paint", async () => {
  const index = await read("yardhub/runtime/index.html");
  const rm = await read("yardhub/runtime/repair-maintenance.html");
  const splash = html => html.match(/<div id="yardhubBootSplash"[\s\S]*?<p class="yardhub-boot-splash-text">Opening WS PILOT…<\/p><\/div><\/div>/)?.[0];
  assert.ok(splash(index), "index.html has the splash");
  assert.equal(splash(rm), splash(index), "R&M uses the identical splash markup");
  assert.match(rm, /<body><div id="yardhubBootSplash"/, "R&M splash is the first thing in <body>");
  for (const [page, html] of [["index.html", index], ["repair-maintenance.html", rm]]) {
    assert.match(html, /<head>\n<script src="yardhub-storage-scope\.js"><\/script>\n<script src="yardhub-boot-gate\.js"><\/script>/, page + " loads the boot gate straight after the storage scope");
    assert.match(html, /<link rel="stylesheet" href="yardhub-connect\.css">/, page + " has the splash CSS in <head>");
  }
  const gate = await read("yardhub/runtime/yardhub-boot-gate.js");
  for (const api of ["YARDHUB_BOOT_REVEAL", "YARDHUB_BOOT_HOLD", "YARDHUB_OPEN_MODULE"]) assert.match(gate, new RegExp("window\\." + api + "="));
  assert.match(await read("yardhub/runtime/gatelog-app.js"), /YARDHUB_OPEN_MODULE\('gatelog'/);
  assert.match(index, /YARDHUB_OPEN_MODULE\('downtime'/);
  assert.match(await read("yardhub/runtime/repair-maintenance-launch.js"), /YARDHUB_BOOT_HOLD\?\.\('repair-maintenance'\)/);
  assert.match(await read("yardhub/runtime/repair-maintenance-app.js"), /YARDHUB_BOOT_REVEAL\?\.\('repair-maintenance'\)/);
});

test("GitHub connection gate uses the shared YARD HUB visual tokens on every page", async () => {
  const css = await read("yardhub/runtime/yardhub-connect.css");
  for (const token of ["#07131c", "#334b5d", "#f3f6f8", "#9aafbd", "#ffc400", "#1a2d3b"]) assert.match(css, new RegExp(token, "i"));
  assert.doesNotMatch(css, /#f0c43b|#111d2c|#07111f|Arial/i);
  for (const page of ["index.html", "repair-maintenance.html", "central-bank-admin.html"]) {
    const html = await read("yardhub/runtime/" + page);
    assert.match(html, /<link rel="stylesheet" href="yardhub-connect\.css">/);
    assert.doesNotMatch(html, /id="yardhub-github-connect-style"|DOWNTIMEUI · INDEPENDENT|data-create-private/);
    assert.match(html, /class="yardhub-github-connect-wordmark"><img class="wspilot-logo wspilot-logo-compact" src="assets\/brand\/wspilot-logo-compact\.svg" width="650" height="108" alt="WS PILOT"><\/div>/);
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

test("WS PILOT brand: the product is never called YARD HUB on any served page, and the logo and icons ship as files", async () => {
  const served = [...runtimeFiles.filter(file => /\.(html|js|css)$/.test(file) && !/[\\/](vendor|functions)[\\/]/.test(file)),
    ...(await walk(resolve(root, "yardhub/services"))).filter(file => /\.(ts|mjs|js)$/.test(file))];
  for (const file of served) assert.doesNotMatch(await readFile(file, "utf8"), /YARD\s+HUB|YARD OPERATIONS CORE/i, relative(root, file));
  const index = await read("yardhub/runtime/index.html");
  assert.match(index, /<title>WS PILOT<\/title>/);
  assert.match(index, /<meta name="apple-mobile-web-app-title" content="WS PILOT">/);
  assert.match(index, /<link rel="icon" href="assets\/brand\/wspilot-icon\.svg" type="image\/svg\+xml">/);
  assert.match(index, /<link rel="apple-touch-icon" href="assets\/brand\/apple-touch-icon\.png" sizes="180x180">/);
  assert.match(index, /<p class="yardhub-boot-splash-text">Opening WS PILOT…<\/p>/);
  assert.match(index, /<span>WS PILOT · WORKSITE PILOT<\/span>/);
  assert.match(index, /Connect WS PILOT to GitHub/);
  assert.doesNotMatch(index, /placeholder="e\.g\. YARDHUB/);
  for (const name of ["wspilot-logo.svg", "wspilot-logo-light.svg", "wspilot-logo-compact.svg", "wspilot-logo-compact-light.svg", "wspilot-icon.svg"]) {
    const svg = await read("yardhub/runtime/assets/brand/" + name);
    // Outlined artwork: no <text>, no web font and no external reference.
    assert.doesNotMatch(svg, /<text|font-family|@import|href=/i, name);
  }
});
