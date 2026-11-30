// WS PILOT rebrand: the small wordmark in the GATELOG, DOWNTIME and R&M headers is the product
// (WS PILOT, no ®), the module names stay, and no served page shows the old DOWNTIME® or
// YARDHUB / YARD HUB product name to a person. Code identifiers (YARDHUB_OPEN_MODULE,
// yardhub-* classes, storage keys, file names) are not user-visible and are not checked here.
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const root = path.resolve(new URL("..", import.meta.url).pathname);
const read = rel => readFile(path.join(root, rel), "utf8");

const gatelog = await read("yardhub/runtime/gatelog-app.js");
const index = await read("yardhub/runtime/index.html");
const rm = await read("yardhub/runtime/repair-maintenance.html");
const bank = await read("yardhub/runtime/central-bank-admin.html");
const overview = await read("yardhub/runtime/plant-overview-preview.html");

// 1. Header wordmarks: WS PILOT, no ®, underline rule kept.
assert.match(gatelog, /<div class="gatelog-brand"><div class="gatelog-brand-name">WS PILOT<\/div><div class="gatelog-brand-rule"><\/div><div class="gatelog-session-label ws-head-person">HUB AUTHENTICATED AS<strong id="gatelogSessionUser">—<\/strong><\/div><\/div>/, "GATELOG header wordmark is WS PILOT with its rule, with the signed-in name under it");
assert.match(rm, /<div class="downtime-mark">WS PILOT<\/div><div class="mark-rule"><\/div>/, "R&M header wordmark is WS PILOT with its rule");
assert.match(index, /<div class="brand"><span class="downtime-brand-name" aria-hidden="true">WS PILOT<\/span><span class="downtime-brand-rule" aria-hidden="true"><\/span><span class="downtime-visually-hidden">WS PILOT — Worksite Pilot<\/span><\/div>/,
  "DOWNTIME header wordmark is WS PILOT; its accessible name is the product, not the module tagline");

// 2. Module names a person sees are kept.
assert.match(gatelog, /<h1><span class="gatelog-title-slash">\/<\/span><span class="gatelog-title-main">GATE<\/span><span class="gatelog-title-light">LOG<\/span><\/h1><p>CUSTOMER AND SITE ENTRY MANAGEMENT<\/p>/);
assert.match(index, /<h1><span class="downtime-title-slash">\/<\/span><span class="downtime-title-main">DOWN<\/span><span class="downtime-title-light">TIME<\/span><\/h1><p>PLANT DOWNTIME TRACKER<\/p>/);
assert.match(rm, /<div class="hero-word"><span class="slash">\/<\/span><span class="r">R<\/span><span>&amp;<\/span><span class="m">M<\/span><\/div>\s*<p class="hero-tag">REPAIRS &amp; MAINTENANCE<\/p>/);
for (const label of ["GATELOG", "DOWNTIME", "DAILY", "R&amp;M", "STAFF MANAGEMENT", "HUB SETTINGS"]) assert.ok(index.includes("<strong>" + label + "</strong>"), "hub tile " + label + " kept");
assert.ok(index.includes("HUB AUTHENTICATED AS") || gatelog.includes("HUB AUTHENTICATED AS"), "HUB AUTHENTICATED AS kept");
for (const html of [gatelog, rm]) assert.ok(html.includes("HUB AUTHENTICATED AS"));

// 3. Product name on the login screen, PDF metadata and admin pages.
assert.ok(index.includes("<h2>WS PILOT · SIGN IN</h2>"), "app sign-in heading is the product, not DOWNTIME");
assert.ok(!index.includes("DOWNTIME · CENTRAL LOGIN"));
assert.match(index, /<p>WORKSITE PILOT<\/p><\/div><div class="auth-divider"/, "sign-in card keeps the WORKSITE PILOT line");
assert.equal((index.match(/author:'WS PILOT'/g) || []).length, 2, "DOWNTIME PDFs are authored by WS PILOT");
assert.match(bank, /<title>WS PILOT · Master Configuration<\/title>/);
assert.match(overview, /<title>WS PILOT · DOWNTIME Plant Overview<\/title>/);
assert.match(index, /<title>WS PILOT<\/title>/);

// 4. No served page shows the old product names to a person.
async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!["vendor", "functions"].includes(entry.name)) out.push(...await walk(full)); }
    else if (/\.(html|js|css|svg|json|webmanifest)$/.test(entry.name)) out.push(full);
  }
  return out;
}
// Strip comments and console.* developer logs; what remains is what a person can read.
const userVisible = text => text
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:"'\\])\/\/[^\n]*/g, "$1")
  .replace(/console\.(?:warn|error|log|info|debug)\([^\n]*?\)\s*[;}]/g, "");
for (const file of await walk(path.join(root, "yardhub/runtime"))) {
  const text = await readFile(file, "utf8");
  const rel = path.relative(root, file);
  assert.doesNotMatch(text, /DOWNTIME\s*(?:<sup>\s*)?(?:®|&reg;|&#174;)/i, rel + " still shows DOWNTIME®");
  assert.doesNotMatch(text, /YARD\s+HUB/i, rel + " shows YARD HUB");
  const visible = userVisible(text);
  // Plain-word YARDHUB in markup text, titles, alt, aria-label, title= or placeholder.
  assert.doesNotMatch(visible, />[^<>]*\bYARDHUB\b(?![-_.:\/])[^<>]*</i, rel + " shows YARDHUB as page text");
  assert.doesNotMatch(visible, /\b(?:alt|aria-label|title|placeholder)\s*=\s*["'][^"']*\bYARDHUB\b(?![-_])/i, rel + " shows YARDHUB in an attribute");
  assert.doesNotMatch(visible, /(?:textContent|innerText|alert|confirm|status)\s*\(?\s*=?\s*["'`][^"'`]*\bYARDHUB\b(?![-_.:\/])/i, rel + " shows YARDHUB in a message");
}
console.log("WS PILOT brand: header wordmarks, module names and served pages pass.");
