// Plain-language UIX lock: the copy/layout PR must not remove or change any control.
// Static checks against a committed baseline taken from origin/main, plus a browser walk as the
// test user DEV on an in-memory fake GitHub. No real token, repository or live data.
// Env: DIST (default dist), SHOTS (default ci-screens/uix-plain-language).
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage, rmFrame } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const read = f => readFile(new URL("../" + f, import.meta.url), "utf8");
const baseline = JSON.parse(await read("tests/fixtures/uix-plain-language-baseline.json"));
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

// ---------- static checks
for (const [file, ids] of Object.entries(baseline.ids)) {
  const html = await read("yardhub/runtime/" + file);
  const now = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  // Undo Last Action was removed from the DOWNTIME day screen on the owner's request.
  const missing = ids.filter(id => !now.has(id) && !(file === "index.html" && id === "undoBtn"));
  check(missing.length === 0, file + ": control ids removed vs main: " + missing.join(", "));
}
const index = await read("yardhub/runtime/index.html");
const settingsJs = await read("yardhub/runtime/yard-hub-settings.js");
const bank = await read("yardhub/runtime/central-bank-admin.html");
// Danger panel keeps the exact confirmation, the execute id and handler, and the same hidden logic.
check(/<section id="yardHubIdentityReset"[^>]*\shidden[^>]*>/.test(index), "danger panel section still starts hidden");
check(index.includes('<label>TYPE KEEP DEV - CLEAR USERS STAFF PHOTOS<input id="yardHubResetConfirmation" type="text" maxlength="48" autocomplete="off" spellcheck="false" placeholder="KEEP DEV - CLEAR USERS STAFF PHOTOS"></label>'), "type-to-confirm field unchanged");
check(/<details id="yardHubIdentityResetDisclosure"(?![^>]*\sopen)[^>]*>[\s\S]*?id="yardHubIdentityResetExecute"[\s\S]*?<\/details>\s*<\/section>/.test(index), "execute button sits inside a closed Danger zone disclosure inside the panel");
check(settingsJs.includes("if(confirmation!=='KEEP DEV - CLEAR USERS STAFF PHOTOS')"), "confirmation phrase check unchanged");
check(settingsJs.includes("$('yardHubIdentityResetExecute')?.addEventListener('click',executeIdentityReset);"), "execute handler unchanged");
check(settingsJs.includes("resetPanel.hidden=!rootDev();"), "danger panel hidden logic unchanged");
// Add User keeps both role selects and the legacy tier field.
for (const id of ["yardHubUserYardRole", "yardHubStaffRole", "yardHubLegacyTierField", "yardHubUserHubTier", "yardHubUserDowntimeTier", "yardHubStaffDepartment"]) check(index.includes('id="' + id + '"'), "Add User keeps #" + id);
check(/<label id="yardHubLegacyTierField" hidden>[^<]*<select id="yardHubUserHubTier" disabled><\/select><\/label>/.test(index), "legacy tier field keeps hidden + disabled");
for (const v of ["SCPL", "R&amp;M", "Management", "SCFL", "Traffic"]) check(index.includes('<option value="' + v + '">'), "department option value " + v + " kept");
check(settingsJs.includes("'LEGACY WS PILOT · '+(user.hubTier||'USER')"), "LEGACY WS PILOT · USER badge unchanged");
// Central Data Bank loads the client before the bootstrap, as index.html does.
const clientAt = s => s.indexOf('<script src="central-bank-client.js'), bootAt = s => s.indexOf('<script type="module" src="github-bootstrap.js"></script>');
check(clientAt(bank) > 0 && clientAt(bank) < bootAt(bank), "CDB loads central-bank-client.js before github-bootstrap.js");
check(clientAt(index) > 0 && clientAt(index) < bootAt(index), "index loads central-bank-client.js before github-bootstrap.js");
for (const section of ["dept-downtime", "dept-floor", "dept-checksheets", "dept-rm", "dept-yardhub"]) check(bank.includes('data-section="' + section + '"'), "CDB keeps section " + section);
check(!/data foundation of DOWNTIME|DOWNTIME · CENTRAL DATA BANK|DOWNTIME <span>\/<\/span> CENTRAL DATA BANK|existing HUB Settings workflow/.test(bank), "CDB leftover DOWNTIME / HUB Settings wording replaced");
// GATELOG unchanged, platform mode off, HUB SETTINGS and Plant On/Off still hidden, CDB still opens in a new tab.
// GATELOG changes only in its header cluster (aligned with DOWNTIME and R&M on the owner's request):
// gatelog-app.css is only appended to, and gatelog-app.js differs only by the REFRESH / MENU / HOME words
// under the icons and the signed-in name moving under the WS PILOT wordmark.
const sha256 = data => createHash("sha256").update(data).digest("hex");
const gatelogCss = await readFile(new URL("../yardhub/runtime/gatelog-app.css", import.meta.url));
check(sha256(gatelogCss.subarray(0, baseline.gatelogAppendOnlyBytes["gatelog-app.css"])) === baseline.gatelogSha256["gatelog-app.css"], "gatelog-app.css must only be appended to");
const gatelogJs = (await read("yardhub/runtime/gatelog-app.js"))
  .replace(/<span class="ws-head-word" aria-hidden="true">(?:REFRESH|MENU|HOME)<\/span>/g, "")
  .replace('<div class="gatelog-brand-rule"></div><div class="gatelog-session-label ws-head-person">HUB AUTHENTICATED AS<strong id="gatelogSessionUser">—</strong></div></div>\n  <div class="gatelog-hero-actions">\n', '<div class="gatelog-brand-rule"></div></div>\n  <div class="gatelog-hero-actions">\n   <div class="gatelog-session-label">HUB AUTHENTICATED AS<strong id="gatelogSessionUser">—</strong></div>\n');
check(sha256(gatelogJs) === baseline.gatelogSha256["gatelog-app.js"], "gatelog-app.js must change only in the header cluster");
const gatelogCssText = gatelogCss.toString("utf8");
check(gatelogCssText.includes(".gatelog-hero{overflow:visible}") && /\.gatelog-hero\{[^}]*overflow:hidden/.test(gatelogCssText), "GATELOG hero overflow pair kept");
check(/enabled:\s*false/.test(await read("yardhub/runtime/platform-config.js")), "platform-config stays { enabled: false }");
check(/<button class="yard-tile yard-tile-active" id="yardHubSettingsBtn"[^>]*\shidden>/.test(index), "HUB SETTINGS tile still hidden in HTML");
check(settingsJs.includes("if(button){button.hidden=true;button.addEventListener('click',openSettings)}"), "HUB SETTINGS tile hidden logic unchanged");
check(index.includes('<div id="plantStatusControls" class="plant-status-row" style="display:none" hidden aria-hidden="true">'), "Plant On/Off row still hidden");
check(index.includes('<a id="centralAdminNav" class="nav central-admin-nav" href="central-bank-admin.html" target="_blank" rel="noopener" style="display:none">'), "centralAdminNav keeps target=_blank");
// No old product name in the copy this PR added.
const added = [...index.matchAll(/<style id="uix-plain-language">[\s\S]*?<\/script>/g)].map(m => m[0]).join("\n");
// Internal lowercase class names (yardhub-…) are not visible; product-name spellings are.
check(added.length > 0 && !/YARDHUB|YARD HUB|Yard Hub/.test(added.replace(/\/\*[\s\S]*?\*\//g, "")), "new UIX block has no YARDHUB product name");

// ---------- browser walk (DEV, fake GitHub)
const root = path.resolve(process.env.DIST || "dist");
const SHOTS = process.env.SHOTS || "ci-screens/uix-plain-language";
await mkdir(SHOTS, { recursive: true });
const REPO = "UIX-PLAIN-DATA", TOKEN = "uix-plain-token";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webp": "image/webp" };
const gh = createFakeGitHubMulti(); gh.addRepository(REPO); gh.addToken(TOKEN, { repos: [REPO], contents: "write" });
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const p = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const file = path.resolve(root, "." + p); if (!file.startsWith(root + path.sep)) throw new Error("outside");
    const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(body);
  } catch { res.writeHead(404); res.end("Not found"); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route(/^https?:\/\/(?!127\.0\.0\.1|api\.github\.com).*/, r => r.abort());
  await context.route("https://api.github.com/**", async route => {
    const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
    const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
    await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
  });
  const page = await context.newPage();
  const errors = []; page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.dismiss());
  await page.goto(base + "/index.html", { waitUntil: "networkidle" });
  await page.locator("#yardhub-github-connect-overlay").waitFor({ state: "visible", timeout: 30000 });
  check(await page.locator(".yardhub-github-connect-lead").isVisible(), "connect screen opens with the plain line");
  check(!(await page.locator(".yardhub-github-connect-it").evaluate(d => d.open)), "Details for IT is closed by default");
  for (const n of ["owner", "repo", "branch", "token"]) check(await page.locator('#yardhub-github-connect-form [name="' + n + '"]').count() === 1, "connect field " + n + " kept");
  await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
  await page.click('#yardhub-github-connect-form button[type="submit"]');
  await page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 30000 });
  await page.click("#firstDevBootstrapPanel summary");
  await page.fill("#devBootstrapPin", "2468"); await page.fill("#devBootstrapPinConfirm", "2468");
  await page.click("#initialiseDevBtn");
  await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
  await page.selectOption("#centralUsername", "DEV");
  for (const d of "2468") await page.click('[data-pinpad="teamPin"] [data-key="' + d + '"]');
  await page.click("#unlockBtn");
  await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  await page.waitForFunction(() => document.getElementById("launchRepairMaintenanceBtn")?.disabled === false, null, { timeout: 60000 });
  await page.waitForTimeout(600);
  const hub = await page.evaluate(() => ({ settingsHidden: document.getElementById("yardHubSettingsBtn").hidden, statuses: [...document.querySelectorAll(".yard-tile-status")].map(n => n.textContent.trim()), text: document.body.innerText }));
  check(hub.settingsHidden, "HUB SETTINGS tile hidden for DEV");
  check(hub.statuses.includes("LIVE APPLICATION") && !hub.statuses.includes("LIVE MODULE"), "every live tile says LIVE APPLICATION: " + hub.statuses.join(", "));
  check(!/YARD\s*HUB|YARDHUB/i.test(hub.text), "hub shows no old product name");
  await page.screenshot({ path: path.join(SHOTS, "hub.png"), fullPage: true });
  // Users: danger zone closed, execute still there and enabled only by the same rules.
  await page.click("#launchStaffManagementBtn"); await page.locator("#yardHubSettingsScreen").waitFor({ state: "visible", timeout: 20000 });
  await page.click("#yardHubSettingsUsers"); await page.locator("#yardHubUsersView").waitFor({ state: "visible" }); await page.waitForTimeout(1200);
  const danger = await page.evaluate(() => ({ panelHidden: document.getElementById("yardHubIdentityReset").hidden, open: document.getElementById("yardHubIdentityResetDisclosure").open, exec: !!document.getElementById("yardHubIdentityResetExecute") }));
  check(danger.exec && danger.open === false, "Danger zone closed by default with the execute button inside");
  if (!danger.panelHidden) { await page.click("#yardHubIdentityResetDisclosure > summary"); check(await page.locator("#yardHubIdentityResetExecute").isVisible(), "execute visible after opening Danger zone"); }
  await page.screenshot({ path: path.join(SHOTS, "users.png"), fullPage: true });
  await page.click("#yardHubUserAdd"); await page.locator("#yardHubUserModal").waitFor({ state: "visible" });
  const add = await page.evaluate(() => ({ yard: !!document.getElementById("yardHubUserYardRole"), staff: !!document.getElementById("yardHubStaffRole"), legacy: !!document.getElementById("yardHubLegacyTierField"), legacyHidden: document.getElementById("yardHubLegacyTierField").hidden, advOpen: document.getElementById("yardHubUserAdvanced").open, text: document.getElementById("yardHubUserModal").innerText }));
  check(add.yard && add.staff && add.legacy, "Add User keeps both role selects and the legacy tier field");
  check(add.legacyHidden && add.advOpen === false, "legacy tier field still hidden, Advanced closed");
  check(/JOB ROLE \(SETS WHAT THEY CAN OPEN\)/.test(add.text) && /JOB ON THE PLANT/.test(add.text) && /Site Crew Picking Line \(SCPL\)/.test(add.text), "Add User plain labels shown");
  await page.click("#yardHubUserCancel");
  // DOWNTIME: Plant On/Off hidden, week note additive, both entry buttons kept.
  await page.goto(base + "/index.html", { waitUntil: "networkidle" }); await signInAgainIfAsked(page); await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  await page.click("#launchDowntimeBtn"); await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(1500);
  const dt = await page.evaluate(() => ({ plantHidden: document.getElementById("plantStatusControls").hidden && document.getElementById("plantOperatorToggle").hidden, add: !!document.getElementById("addEntry"), undo: !!document.getElementById("undoBtn"), note: document.getElementById("uixWeekNote")?.hidden ? "" : document.getElementById("uixWeekNote")?.textContent || "", sunday: new Date().getDay() === 0 }));
  check(dt.plantHidden, "Plant On/Off still hidden");
  check(dt.add && !dt.undo, "ADD DOWNTIME ENTRY kept; Undo Last Action removed (owner request)");
  check(dt.sunday ? /^No shift on Sundays\. Showing last week \(.+\)\.$/.test(dt.note) : /^THIS WEEK · /.test(dt.note), "week note matches the day: " + dt.note);
  await page.screenshot({ path: path.join(SHOTS, "downtime.png"), fullPage: true });
  // Central Data Bank opens past the connect form (client loaded).
  await page.goto(base + "/central-bank-admin.html", { waitUntil: "networkidle" }); await page.waitForTimeout(2000);
  const cdb = await page.evaluate(() => ({ client: typeof window.DowntimeCentral?.configureGitHubRuntime === "function", overlayHidden: !!document.getElementById("yardhub-github-connect-overlay")?.hidden, text: document.body.innerText }));
  check(cdb.client, "CDB has window.DowntimeCentral from central-bank-client.js");
  check(cdb.overlayHidden && !/configureGitHubRuntime/.test(cdb.text), "CDB no longer stops on the connect form error");
  await page.screenshot({ path: path.join(SHOTS, "central-data-bank.png"), fullPage: true });
  check(errors.length === 0, "page errors: " + errors.join(" | "));
  await context.close();
} finally {
  await browser.close(); server.close();
}
if (failures.length) { console.log("UIX plain-language findings:\n - " + failures.join("\n - ")); assert.fail(failures.length + " check(s) failed"); }
console.log("UIX plain-language: all checks passed. Screenshots in " + SHOTS);
