// Locks the five owner-approved changes (November 2026) in Chromium against the in-memory fake GitHub.
// Test users and presets are harness data (DEV, ANNA, TEST AREA / TEST REASON), not live staff or live data.
//  1. The company stays signed in (reload, new tab, browser restart) until LOG OUT COMPANY;
//     the user is signed out on every reload and new tab.
//  2. R&M opens in the page; HOME returns to the hub without a reload; a reload lands on the hub.
//  3. Part / area and reason are single buttons with pop-ups; reasons per area (starting empty), a tile per area.
//  4. DAILY CHECKLIST and CREW inside DAY TO DAY, no Undo, full-width ADD DOWNTIME ENTRY.
//  5. The header right cluster is the same on GATELOG, DOWNTIME and R&M.
import assert from "node:assert/strict";
import http from "node:http";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";
import { signInAgainIfAsked, hubOrPin, rmFrame } from "./support/hub-sign-in.mjs";

const root = path.resolve(process.env.DIST || "dist");
const SHOTS = path.resolve(process.env.SHOTS || "ci-screens/five-approved");
await mkdir(SHOTS, { recursive: true });
const REPO = "FIVE-APPROVED-DATA", TOKEN = "five-approved-token", PLATFORM = "YARDHUB-PLATFORM";
const BANK = "database/yardhub-primary/tables/downtime_central_bank.json";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webp": "image/webp" };
const platformConfig = "export const YARDHUB_PLATFORM_CONFIG = Object.freeze(" + JSON.stringify({ enabled: true, owner: "aka30art", repo: PLATFORM, branch: "main", readToken: "read-token" }) + ");\n";

function serve(platform) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const p = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
      if (platform && p === "/platform-config.js") { res.writeHead(200, { "Content-Type": mime[".js"], "Cache-Control": "no-store" }); res.end(platformConfig); return; }
      const file = path.resolve(root, "." + p); if (!file.startsWith(root + path.sep)) throw new Error("outside");
      const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(body);
    } catch { res.writeHead(404); res.end("Not found"); }
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r(server)));
}
const external = [];
async function wire(context, gh, server) {
  const port = server.address().port;
  await context.route(/^https?:\/\/.*/, async route => {
    const url = route.request().url(), host = new URL(url).host;
    if (host === "127.0.0.1:" + port) return route.continue();
    if (host === "api.github.com") {
      const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
      const result = gh.handle(req.method(), url, body, await req.allHeaders());
      return route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
    }
    if (host === "github-native.invalid") return route.continue();
    external.push(url); return route.abort();
  });
}
const errors = [];
function watch(page, name) { page.on("pageerror", e => errors.push(name + ": " + e.message)); page.on("dialog", d => d.accept()); return page; }
const settled = page => page.waitForFunction(() => !document.documentElement.classList.contains("yardhub-booting") && !document.documentElement.classList.contains("yardhub-connect-pending"), null, { timeout: 60000 }).catch(() => {});
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + ".png") });
async function pinIn(page, user, pin) {
  await page.waitForFunction(u => [...document.querySelectorAll("#centralUsername option")].some(o => o.value === u), user, { timeout: 60000 });
  await page.selectOption("#centralUsername", user);
  for (const d of pin) await page.click('[data-pinpad="teamPin"] [data-key="' + d + '"]');
  await page.click("#unlockBtn");
}
const userSessionKeys = page => page.evaluate(() => {
  const raw = [];
  for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (/central-session/.test(k)) raw.push(k);
  return raw;
});
const companyStorage = page => page.evaluate(async () => {
  const keys = s => Object.keys(s).filter(k => /company-session:v1$/.test(k));
  let idbKeys = -1;
  try {
    idbKeys = await new Promise((resolve, reject) => {
      const req = window.YARDHUB_STORAGE_SCOPE.openBaseDatabase("company-session-keys", 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("keys")) req.result.createObjectStore("keys"); };
      req.onsuccess = () => { const db = req.result; const tx = db.transaction("keys", "readonly"); const c = tx.objectStore("keys").count(); c.onsuccess = () => { resolve(c.result); db.close(); }; c.onerror = () => reject(c.error); };
      req.onerror = () => reject(req.error);
    });
  } catch { idbKeys = -1; }
  return { local: keys(localStorage), session: keys(sessionStorage), idbKeys, active: window.YARDHUB_STORAGE_SCOPE.activeCompany(), companyLoginVisible: !!document.querySelector(".yardhub-company-login-form") && document.querySelector(".yardhub-company-login-form").getBoundingClientRect().height > 0 };
});

// Header cluster facts for one module (page or R&M frame).
const HEAD = {
  downtime: { buttons: ".shell>.side>.downtime-refresh-icon, .shell>.side>.nav-menu>summary, .shell>.side>#backToYardHub", word: ".downtime-hero-word" },
  gatelog: { buttons: ".gatelog-hero-actions .gatelog-hero-icon", word: ".ws-head-word", name: ".gatelog-brand .gatelog-session-label", mark: ".gatelog-brand-name", title: ".gatelog-hero-title h1" },
  rm: { buttons: ".hero-actions .icon-button", word: ".rm-icon-word", name: ".rm-brand .session-label", mark: ".rm-brand .downtime-mark", title: ".hero-word" }
};
const headerFacts = (target, sel) => target.evaluate(sel => {
  const shown = el => !!el && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden" && el.getBoundingClientRect().width > 0;
  const buttons = [...document.querySelectorAll(sel.buttons)].filter(shown).map(el => {
    const b = el.getBoundingClientRect(), g = el.querySelector("svg").getBoundingClientRect(), w = [...el.querySelectorAll(sel.word)].find(shown);
    const wr = w && w.getBoundingClientRect();
    return { wordLeft: wr ? wr.left : null, wordRight: wr ? wr.right : null, w: Math.round(b.width), h: Math.round(b.height), dx: Math.round((g.left + g.width / 2) - (b.left + b.width / 2)), dy: Math.round((g.top + g.height / 2) - (b.top + b.height / 2)), svg: Math.round(g.width), word: w ? w.textContent.trim() : null, wordBelow: !!wr && wr.top >= b.bottom - 1, left: b.left, right: b.right, top: b.top, bottom: b.bottom };
  });
  buttons.sort((a, b) => a.left - b.left); // visual order, left to right
  let name = null, mark = null;
  if (sel.name) {
    const n = document.querySelector(sel.name), r = n.getBoundingClientRect(), tr = document.createRange(); tr.selectNodeContents(document.querySelector(sel.title)); const t = tr.getBoundingClientRect();
    const fs = parseFloat(getComputedStyle(document.querySelector(sel.title)).fontSize);
    name = { text: n.innerText.replace(/\s+/g, " ").trim(), oneLine: r.height <= 16, clearOfButtons: r.right <= Math.min(...buttons.map(b => b.left)) - 4, clearOfTitle: r.bottom <= t.top + fs * 0.2, left: Math.round(r.left), truncated: n.scrollWidth > n.clientWidth + 1 };
    const m = document.querySelector(sel.mark), mr = document.createRange(); mr.selectNodeContents(m);
    mark = { lines: new Set([...mr.getClientRects()].map(x => Math.round(x.top))).size, left: Math.round(m.getBoundingClientRect().left) };
  }
  return { buttons, name, mark, scrollX: document.documentElement.scrollWidth > innerWidth + 1 };
}, sel);

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const results = [];
try {
  // ===================================================================== single company (DEV)
  {
    const gh = createFakeGitHubMulti(); gh.addRepository(REPO); gh.addToken(TOKEN, { repos: [REPO], contents: "write" });
    const bank = () => JSON.parse(gh.readFile(REPO, BANK) || "null")?.rows?.[0]?.payload;
    const server = await serve(false);
    const base = "http://127.0.0.1:" + server.address().port;
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await wire(context, gh, server);
      const page = watch(await context.newPage(), "single");
      const requested = []; page.on("request", r => requested.push(r.url()));
      await page.goto(base + "/index.html", { waitUntil: "networkidle" });
      await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
      await page.click('#yardhub-github-connect-form button[type="submit"]');
      await page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 30000 });
      await page.click("#firstDevBootstrapPanel summary");
      await page.fill("#devBootstrapPin", "2468"); await page.fill("#devBootstrapPinConfirm", "2468");
      await page.click("#initialiseDevBtn");
      await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
      await pinIn(page, "DEV", "2468");
      await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });

      // ---- 1. The user session lives in memory only and never survives a reload or a new tab.
      assert.deepEqual(await userSessionKeys(page), [], "user session is not written to browser storage");
      await page.evaluate(() => { localStorage.setItem("yardhub:central-session:v1", JSON.stringify(window.DowntimeCentral?.session || { token: "old" })); sessionStorage.setItem("yardhub:central-session:v1", "{\"token\":\"old\"}"); });
      await page.reload({ waitUntil: "networkidle" }); await settled(page);
      assert.equal(await hubOrPin(page), "pin", "after a reload the user is signed out (PIN screen)");
      assert.equal(await page.locator("#yardhub-github-connect-form").isVisible().catch(() => false), false, "the data connection is kept");
      assert.deepEqual(await userSessionKeys(page), [], "a stored user session from before is cleared on load");
      await shot(page, "1-single-after-reload-user-signed-out");
      const tab2 = watch(await context.newPage(), "single-tab2");
      await tab2.goto(base + "/index.html", { waitUntil: "networkidle" }); await settled(tab2);
      assert.equal(await hubOrPin(tab2), "pin", "a new tab asks the user to sign in");
      await tab2.close();
      results.push("1 single: user signed out after reload and in a new tab; old stored session cleared");
      await pinIn(page, "DEV", "2468");
      await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
      await page.waitForFunction(() => document.getElementById("launchRepairMaintenanceBtn")?.disabled === false, null, { timeout: 60000 });

      // ---- 3a. No areas or reasons yet: the entry form still works with typed values.
      await page.click("#launchDowntimeBtn"); await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(600);
      await page.click("#addEntry"); await page.locator("#entryModal.show").waitFor({ state: "visible" });
      assert.equal(await page.locator("#entryReasonPick").isDisabled(), true, "Reason waits for a part / area");
      await page.click("#entryAreaPick"); await page.locator("#areaPickerModal.show").waitFor({ state: "visible" });
      assert.equal(await page.locator("#areaButtons [data-preset]").count(), 0, "no area presets yet");
      await page.click("#areaPickerClose");
      await page.fill("#areaManual", "TYPED AREA");
      assert.equal(await page.locator("#entryReasonPick").isDisabled(), false, "a typed part / area enables Reason");
      await page.fill("#reasonManual", "TYPED REASON");
      await page.click("#cancelEntry");

      // ---- 3b. Presets: two areas; reasons start empty and are added per area only.
      const openSettings = async section => {
        await page.evaluate(() => { const d = document.querySelector("details.nav-menu"); if (d) d.open = true; document.querySelector('.nav[data-view="settings"]').click(); });
        await page.waitForTimeout(300);
        const back = page.locator("[data-settings-back]:visible"); if (await back.count()) { await back.first().click(); await page.waitForTimeout(200); }
        await page.locator('[data-settings-open="' + section + '"]').click(); await page.waitForTimeout(300);
      };
      await openSettings("areas");
      for (const a of ["TEST AREA 1", "TEST AREA 2"]) { await page.fill("#newAreaPreset", a); await page.click("#addAreaPresetBtn"); await page.waitForFunction(a => (document.getElementById("areaPresetAdminMsg")?.textContent || "").includes(a), a, { timeout: 30000 }); }
      await openSettings("reasons");
      const tiles = await page.locator("#reasonAreaTiles [data-reason-area-tile]").evaluateAll(els => els.map(e => ({ key: e.dataset.reasonAreaTile, h: Math.round(e.getBoundingClientRect().height), text: e.innerText.replace(/\s+/g, " ") })));
      assert.deepEqual(tiles.map(t => t.key), ["TEST AREA 1", "TEST AREA 2"], "one tile per part / area, no shared default list");
      assert.ok(tiles.every(t => t.h >= 44 && /No reasons yet/.test(t.text)), "tiles >= 44px and start empty " + JSON.stringify(tiles));
      await shot(page, "3-reason-preset-tiles-empty");
      await page.click('[data-reason-area-tile="TEST AREA 2"]');
      assert.match(await page.locator("#reasonAreaTitle").innerText(), /TEST AREA 2/);
      assert.match(await page.locator("#areaReasonList").innerText(), /No reasons for this part \/ area yet/, "an area's reasons page starts empty");
      for (const r of ["TEST REASON A", "TEST REASON B"]) { await page.fill("#newAreaReason", r); await page.click("#addAreaReasonBtn"); await page.waitForFunction(r => (document.getElementById("areaReasonMsg")?.textContent || "").includes("Added " + r), r, { timeout: 30000 }); }
      await shot(page, "3-reason-preset-area-page");
      assert.deepEqual(bank().appData.areaReasons, { "TEST AREA 2": ["TEST REASON A", "TEST REASON B"] }, "reasons saved for that area only");
      assert.deepEqual(bank().appData.reasons ?? [], [], "nothing is copied into the old flat reason list");
      await page.click("#reasonAreaBack");
      assert.match(await page.locator('[data-reason-area-tile="TEST AREA 2"]').innerText(), /2 reasons/);
      await shot(page, "3-reason-preset-tiles");

      // ---- 3c. Entry pop-ups: area pop-up, then the chosen area's reasons only.
      await page.evaluate(() => { document.querySelector(".nav[data-view='weekly']").click(); }); await page.waitForTimeout(500);
      await page.click("#addEntry"); await page.locator("#entryModal.show").waitFor({ state: "visible" });
      await page.click("#entryAreaPick"); await page.locator("#areaPickerModal.show").waitFor({ state: "visible" });
      const areaPop = await page.locator("#areaButtons [data-preset]").evaluateAll(els => els.map(e => [e.dataset.preset, Math.round(e.getBoundingClientRect().height)]));
      assert.deepEqual(areaPop.map(a => a[0]), ["TEST AREA 1", "TEST AREA 2"]);
      assert.ok(areaPop.every(a => a[1] >= 44), "area pop-up buttons >= 44px " + JSON.stringify(areaPop));
      await shot(page, "3-area-popup");
      await page.click('#areaButtons [data-preset="TEST AREA 2"]');
      await page.locator("#areaPickerModal.show").waitFor({ state: "hidden" });
      assert.equal((await page.locator("#entryAreaPickValue").innerText()).trim(), "TEST AREA 2");
      await page.click("#entryReasonPick"); await page.locator("#reasonPickerModal.show").waitFor({ state: "visible" });
      const reasonPop = await page.locator("#reasonButtons [data-preset]").evaluateAll(els => els.map(e => [e.dataset.preset, Math.round(e.getBoundingClientRect().height)]));
      assert.deepEqual(reasonPop.map(r => r[0]), ["TEST REASON A", "TEST REASON B"]);
      assert.ok(reasonPop.every(r => r[1] >= 44), "reason pop-up buttons >= 44px");
      await shot(page, "3-reason-popup-area-2");
      await page.keyboard.press("Escape");
      await page.locator("#reasonPickerModal.show").waitFor({ state: "hidden" });
      assert.equal(await page.locator("#entryModal.show").isVisible(), true, "Escape closes only the pop-up");
      await page.click("#entryReasonPick"); await page.click('#reasonButtons [data-preset="TEST REASON B"]');
      assert.equal((await page.locator("#entryReasonPickValue").innerText()).trim(), "TEST REASON B");
      // TEST AREA 1 has no reasons yet: empty pop-up that says where to add them (never TEST AREA 2's).
      await page.click("#entryAreaPick"); await page.click('#areaButtons [data-preset="TEST AREA 1"]');
      assert.equal((await page.locator("#reasonManual").inputValue()).trim(), "", "a preset reason from another area is cleared when the area changes");
      await page.click("#entryReasonPick"); await page.locator("#reasonPickerModal.show").waitFor({ state: "visible" });
      assert.equal(await page.locator("#reasonButtons [data-preset]").count(), 0, "no reasons for TEST AREA 1");
      assert.match(await page.locator("#reasonButtons").innerText(), /No reasons for this part \/ area yet\. Add them in Settings › Reason presets › TEST AREA 1/);
      await shot(page, "3-reason-popup-empty-area");
      await page.click("#reasonPickerClose");
      await page.fill("#reasonManual", "TYPED REASON");
      assert.equal((await page.locator("#entryReasonPickValue").innerText()).trim(), "TYPED REASON", "typed reasons still work");
      await page.click("#cancelEntry");
      results.push("3: area / reason pop-ups, reasons per area starting empty, nothing copied from a flat list, typed values kept, works with no presets");

      // ---- 3d. Removing an area keeps its reasons (historical entries are not touched).
      await openSettings("areas");
      await page.locator('#areaPresetAdminList [data-area-preset="TEST AREA 2"] button').click();
      await page.waitForFunction(() => !document.querySelector('#areaPresetAdminList [data-area-preset="TEST AREA 2"]'), null, { timeout: 30000 });
      await page.waitForTimeout(1500);
      assert.deepEqual(bank().appData.areas, ["TEST AREA 1"]);
      assert.deepEqual(bank().appData.areaReasons?.["TEST AREA 2"], ["TEST REASON A", "TEST REASON B"], "removing an area keeps its reason list");
      await page.evaluate(() => { document.querySelector(".nav[data-view='weekly']").click(); }); await page.waitForTimeout(500);

      // ---- 4. DAY TO DAY holds DAILY CHECKLIST and CREW; no Undo; full-width ADD DOWNTIME ENTRY.
      await page.evaluate(() => window.scrollTo(0, 0));
      const day = await page.evaluate(() => {
        const d = document.getElementById("openDailyTasks"), c = document.getElementById("crewSwitchboardBtn"), add = document.getElementById("addEntry"), panel = document.querySelector(".downtime-entry-panel");
        const det = document.querySelector("details.day-setup"); det.open = true;
        const r = el => el.getBoundingClientRect(), pr = r(panel), cs = getComputedStyle(panel);
        return { inside: !!d.closest("details.day-setup") && !!c.closest("details.day-setup"), dH: Math.round(r(d).height), cH: Math.round(r(c).height), undo: !!document.getElementById("undoBtn"),
          addLeft: Math.round(r(add).left - (pr.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth))), addRight: Math.round(pr.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth) - r(add).right), addBg: getComputedStyle(add).backgroundColor };
      });
      assert.deepEqual({ inside: day.inside, undo: day.undo, addLeft: Math.abs(day.addLeft) <= 1, addRight: Math.abs(day.addRight) <= 1, addBg: day.addBg }, { inside: true, undo: false, addLeft: true, addRight: true, addBg: "rgb(255, 196, 0)" }, "day screen layout " + JSON.stringify(day));
      assert.ok(day.dH >= 44 && day.cH >= 44, "DAILY CHECKLIST and CREW >= 44px");
      await page.waitForTimeout(300); await shot(page, "4-day-to-day-open");
      results.push("4: checklist + crew in DAY TO DAY, no Undo, ADD full width and yellow");

      // ---- 5. Header cluster on all three modules, phone and desktop.
      const head = {};
      for (const [vw, vh] of [[390, 844], [320, 760], [1440, 900]]) {
        await page.setViewportSize({ width: vw, height: vh }); await page.waitForTimeout(400);
        await page.evaluate(() => { document.querySelector("details.day-setup").open = false; window.scrollTo(0, 0); });
        head["downtime" + vw] = await headerFacts(page, HEAD.downtime);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.returnToYardHub?.()); await page.locator("#yardHub").waitFor({ state: "visible" });
      await page.click("#launchGatelogBtn"); await page.locator("#gatelogWorkspace .gatelog-screen").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(600);
      for (const [vw, vh] of [[390, 844], [320, 760], [1440, 900]]) { await page.setViewportSize({ width: vw, height: vh }); await page.waitForTimeout(400); head["gatelog" + vw] = await headerFacts(page, HEAD.gatelog); }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.click("#gatelogBack"); await page.locator("#yardHub").waitFor({ state: "visible" });

      // ---- 2. R&M in the page: loaded on first open, no navigation; HOME returns without a reload.
      assert.equal(await page.locator("#rmWorkspaceFrame").count(), 0, "R&M is not loaded before it is opened");
      assert.equal(requested.some(u => /repair-maintenance-app\.js/.test(u)), false, "R&M scripts load on first open only");
      const url0 = page.url(); let navigations = 0;
      page.on("framenavigated", f => { if (f === page.mainFrame()) navigations++; });
      await page.evaluate(() => { window.__noReload = true; });
      await page.click("#launchRepairMaintenanceBtn");
      let rm = await rmFrame(page, 60000);
      await rm.locator("#selectorView").waitFor({ state: "visible", timeout: 60000 });
      assert.equal(page.url(), url0, "R&M opened without changing the address");
      assert.equal(await page.locator("#yardHub").isVisible(), false, "hub hidden behind R&M");
      await rm.waitForFunction(() => window.YardHubAutoRefresh?.running === true, null, { timeout: 30000 });
      assert.equal(await page.evaluate(() => window.YardHubAutoRefresh?.running), false, "the hidden hub's update check pauses while R&M is open (no double checks)");
      for (const [vw, vh] of [[390, 844], [320, 760], [1440, 900]]) { await page.setViewportSize({ width: vw, height: vh }); await page.waitForTimeout(500); head["rm" + vw] = await headerFacts(rm, HEAD.rm); }
      await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
      await shot(page, "2-rm-in-page");
      const frameHandle = await page.$("#rmWorkspaceFrame");
      await rm.click("#backToHub");
      await page.locator("#yardHub").waitFor({ state: "visible", timeout: 15000 });
      assert.equal(await page.locator("#rmWorkspace").isHidden(), true, "R&M workspace hidden after HOME");
      assert.equal(await page.evaluate(() => window.__noReload === true), true, "HOME returned to the hub without a reload");
      assert.equal(navigations, 0, "no navigation while opening and leaving R&M");
      await page.waitForFunction(() => window.YardHubAutoRefresh?.running === true, null, { timeout: 15000 });
      await shot(page, "2-back-on-hub-from-rm");
      await page.click("#launchRepairMaintenanceBtn");
      rm = await rmFrame(page, 60000);
      await rm.locator("#selectorView").waitFor({ state: "visible", timeout: 60000 });
      assert.equal(await page.evaluate(f => f === document.getElementById("rmWorkspaceFrame"), frameHandle), true, "second open reuses the loaded R&M");
      assert.equal(await rm.locator("#machineGrid").count(), 1, "R&M screens are all there");
      // A reload while R&M is open lands on the hub (after the user signs in), not on R&M.
      await page.reload({ waitUntil: "networkidle" }); await settled(page);
      assert.equal(await signInAgainIfAsked(page), "pin");
      await page.waitForTimeout(800);
      assert.equal(await page.locator("#rmWorkspace:not([hidden])").count(), 0, "reload does not restore R&M");
      assert.equal(await page.locator("#yardHub").isVisible(), true, "reload lands on the hub");
      assert.equal(await page.locator("#centralAdminNav").getAttribute("target"), "_blank", "Central Data Bank still opens in a new tab");
      // The old R&M address still works: back to the app, then R&M opens after sign-in.
      await page.goto(base + "/repair-maintenance.html", { waitUntil: "networkidle" });
      await page.waitForURL(/index\.html/, { timeout: 30000 });
      await pinIn(page, "DEV", "2468");
      rm = await rmFrame(page, 60000);
      await rm.locator("#selectorView").waitFor({ state: "visible", timeout: 60000 });
      assert.equal(new URL(page.url()).hash, "", "the R&M address link is cleared after use");
      results.push("2: R&M in page, lazy, HOME without reload, reused on second open, reload lands on hub, old address works");

      // ---- 5 (assertions)
      for (const [key, facts] of Object.entries(head)) {
        const desktop = key.endsWith("1440"), narrow = key.endsWith("320");
        const size = desktop ? 46 : narrow ? 36 : 40;
        assert.ok(facts.buttons.length >= 2, key + ": header buttons " + JSON.stringify(facts));
        for (const b of facts.buttons) {
          assert.equal(b.w, size, key + ": button width " + JSON.stringify(b)); assert.equal(b.h, size, key + ": button height " + JSON.stringify(b));
          assert.ok(Math.abs(b.dx) <= 1 && Math.abs(b.dy) <= 1, key + ": icon centred " + JSON.stringify(b));
          assert.ok(b.word && b.wordBelow, key + ": word under the icon " + JSON.stringify(b));
          assert.ok(b.svg >= 20, key + ": icon size " + JSON.stringify(b));
        }
        for (let i = 1; i < facts.buttons.length; i++) assert.ok(facts.buttons[i].wordLeft - facts.buttons[i - 1].wordRight >= 4, key + ": words under the icons do not touch " + JSON.stringify(facts.buttons.map(b => [b.word, Math.round(b.wordLeft), Math.round(b.wordRight)])));
        assert.equal(facts.scrollX, false, key + ": no sideways scroll");
        if (facts.name) {
          assert.deepEqual({ oneLine: facts.name.oneLine, clearOfButtons: facts.name.clearOfButtons, clearOfTitle: facts.name.clearOfTitle, truncated: facts.name.truncated, markLines: facts.mark.lines }, { oneLine: true, clearOfButtons: true, clearOfTitle: true, truncated: false, markLines: 1 }, key + ": name under WS PILOT on one line, clear of buttons and title " + JSON.stringify(facts.name));
          assert.equal(facts.name.left, facts.mark.left, key + ": name lines up with the WS PILOT wordmark");
          assert.match(facts.name.text, /^HUB AUTHENTICATED AS ?DEV$/);
        }
      }
      for (const vw of [390, 320, 1440]) {
        const words = m => head[m + vw].buttons.map(b => b.word);
        assert.deepEqual(words("gatelog").slice(-2), ["MENU", "HOME"]); assert.deepEqual(words("rm"), ["REFRESH", "REPORTS", "HOME"]); assert.deepEqual(words("downtime"), ["REFRESH", "MENU", "HOME"]);
        const sizes = new Set(["downtime", "gatelog", "rm"].flatMap(m => head[m + vw].buttons.map(b => b.w)));
        assert.equal(sizes.size, 1, vw + "px: same button size on all three modules");
        assert.ok(head["gatelog" + vw].buttons.every(b => b.w >= 36), "GATELOG icons stay at least 36px");
      }
      assert.equal(head.gatelog1440.buttons.length, 3, "GATELOG desktop keeps its refresh icon");
      results.push("5: same button size, centred icons, words under icons, name under WS PILOT on GATELOG and R&M at 320/390/1440");
      await context.close();
    } finally { server.close(); }
  }

  // ===================================================================== company (platform mode)
  {
    const gh = createFakeGitHubMulti();
    gh.addRepository(PLATFORM);
    gh.addToken("read-token", { repos: [PLATFORM], contents: "read" });
    gh.addToken("registry-token", { repos: [PLATFORM], contents: "write" });
    gh.addToken("creator-token", { repos: "all", contents: "none", creation: true });
    const server = await serve(true);
    const base = "http://127.0.0.1:" + server.address().port;
    const profile = await mkdtemp(path.join(os.tmpdir(), "five-approved-profile-"));
    try {
      const devContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await wire(devContext, gh, server);
      const dev = watch(await devContext.newPage(), "platform-dev");
      await dev.goto(base + "/platform-admin.html", { waitUntil: "networkidle" });
      await dev.locator("#viewSetup").waitFor({ state: "visible", timeout: 30000 });
      await dev.fill('#setupForm [name="username"]', "rootdev");
      await dev.fill('#setupForm [name="password"]', "dev-root-password-1");
      await dev.fill('#setupForm [name="passwordConfirm"]', "dev-root-password-1");
      await dev.fill('#setupForm [name="pin"]', "2580");
      await dev.fill('#setupForm [name="registryToken"]', "registry-token");
      await dev.fill('#setupForm [name="creatorToken"]', "creator-token");
      await dev.click('#setupForm button[type="submit"]');
      await dev.locator("#viewLogin").waitFor({ state: "visible", timeout: 60000 });
      await dev.fill('#loginForm [name="username"]', "rootdev");
      await dev.fill('#loginForm [name="password"]', "dev-root-password-1");
      await dev.fill('#loginForm [name="pin"]', "2580");
      await dev.click('#loginForm button[type="submit"]');
      await dev.locator("#viewHome").waitFor({ state: "visible", timeout: 60000 });
      await dev.fill('#createForm [name="name"]', "FIVETEST");
      await dev.fill('#createForm [name="username"]', "fivetest");
      await dev.fill('#createForm [name="password"]', "fivetest-company-password");
      await dev.fill('#createForm [name="passwordConfirm"]', "fivetest-company-password");
      await dev.click("#createRepoBtn");
      await dev.waitForFunction(() => /Created private repository/.test(document.getElementById("createMessage").textContent) || document.getElementById("createMessage").dataset.state === "error", null, { timeout: 60000 });
      const repo = (await dev.locator("#createMessage").textContent()).match(/aka30art\/(YARDHUB-C-[A-Z0-9-]+)/)?.[1];
      assert.ok(repo, "company repository created");
      gh.addToken("pat-fivetest", { repos: [repo], contents: "write" });
      await dev.fill('#createForm [name="companyToken"]', "pat-fivetest");
      await dev.click("#registerBtn");
      await dev.waitForFunction(() => /is ready/.test(document.getElementById("createMessage").textContent), null, { timeout: 90000 });
      await devContext.close();

      // A real browser profile on disk, so "browser restart" is a real close and relaunch.
      const launch = async () => { const ctx = await chromium.launchPersistentContext(profile, { headless: true, args: ["--no-sandbox"], viewport: { width: 390, height: 844 } }); await wire(ctx, gh, server); return ctx; };
      let ctx = await launch();
      let co = watch(ctx.pages()[0] || await ctx.newPage(), "company");
      await co.goto(base + "/index.html", { waitUntil: "networkidle" });
      await co.locator(".yardhub-company-login-form").waitFor({ state: "visible", timeout: 30000 });
      await co.fill('[name="companyUsername"]', "fivetest"); await co.fill('[name="companyPassword"]', "fivetest-company-password");
      await co.click('.yardhub-company-login-form button[type="submit"]');
      await co.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 90000 });
      await co.click("#firstDevBootstrapPanel summary");
      await co.fill("#firstOwnerUsername", "ANNA");
      await co.fill("#devBootstrapPin", "1357"); await co.fill("#devBootstrapPinConfirm", "1357");
      await co.click("#initialiseDevBtn");
      await co.waitForFunction(() => /First OWNER ANNA created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 60000 });
      await pinIn(co, "ANNA", "1357");
      await co.locator("#yardHub").waitFor({ state: "visible", timeout: 60000 });
      let store = await companyStorage(co);
      assert.equal(store.local.length, 1, "company session kept in this browser (encrypted) " + JSON.stringify(store));
      assert.equal(store.session.length, 0, "not only for this tab");
      assert.ok(store.idbKeys >= 1, "its key is in IndexedDB");
      const ciphertext = await co.evaluate(k => localStorage.getItem.call(localStorage, k), store.local[0]).catch(() => null);
      assert.doesNotMatch(JSON.stringify(await co.evaluate(() => Object.entries(localStorage))), /pat-fivetest|fivetest-company-password/, "no plaintext company token or password");
      void ciphertext;

      // Reload: company still signed in, user signed out.
      await co.reload({ waitUntil: "networkidle" }); await settled(co);
      assert.equal(await hubOrPin(co, 60000), "pin", "after a reload: company signed in, user asked for PIN");
      store = await companyStorage(co);
      assert.equal(store.companyLoginVisible, false, "company login not shown after a reload");
      assert.deepEqual(await userSessionKeys(co), [], "no user session in storage");
      await shot(co, "1-company-after-reload-user-signed-out");
      // New tab: the same.
      const tab = watch(await ctx.newPage(), "company-tab2");
      await tab.goto(base + "/index.html", { waitUntil: "networkidle" }); await settled(tab);
      assert.equal(await hubOrPin(tab, 60000), "pin", "new tab: company signed in, user asked for PIN");
      await shot(tab, "1-company-new-tab");
      await tab.close();
      // Browser restart: close the whole browser profile and open it again.
      await ctx.close();
      ctx = await launch();
      co = watch(ctx.pages()[0] || await ctx.newPage(), "company-restart");
      await co.goto(base + "/index.html", { waitUntil: "networkidle" }); await settled(co);
      assert.equal(await hubOrPin(co, 60000), "pin", "after a browser restart: company signed in, user asked for PIN");
      await shot(co, "1-company-after-browser-restart");
      await pinIn(co, "ANNA", "1357");
      await co.locator("#yardHub").waitFor({ state: "visible", timeout: 60000 });
      // A second, separate browser (no shared storage) is not signed in to anything.
      const other = await browser.newContext({ viewport: { width: 390, height: 844 } }); await wire(other, gh, server);
      const op = watch(await other.newPage(), "company-other-browser");
      await op.goto(base + "/index.html", { waitUntil: "networkidle" });
      await op.locator(".yardhub-company-login-form").waitFor({ state: "visible", timeout: 30000 });
      await other.close();

      // LOG OUT COMPANY (the existing control on the PIN screen) clears the ciphertext and the key.
      await co.reload({ waitUntil: "networkidle" }); await settled(co);
      assert.equal(await hubOrPin(co, 60000), "pin");
      await co.locator("#companyLogoutBtn").waitFor({ state: "visible", timeout: 30000 });
      await shot(co, "1-company-pin-screen-with-log-out-company");
      await co.click("#companyLogoutBtn");
      await co.locator(".yardhub-company-login-form").waitFor({ state: "visible", timeout: 60000 });
      await settled(co);
      store = await companyStorage(co);
      assert.deepEqual({ local: store.local, session: store.session, idbKeys: store.idbKeys, active: store.active }, { local: [], session: [], idbKeys: 0, active: null }, "logout clears the company session and its key " + JSON.stringify(store));
      await co.reload({ waitUntil: "networkidle" });
      await co.locator(".yardhub-company-login-form").waitFor({ state: "visible", timeout: 30000 });
      await shot(co, "1-company-after-log-out");
      results.push("1 company: kept after reload, new tab and browser restart; user signed out each time; LOG OUT COMPANY clears ciphertext + IndexedDB key");
      await ctx.close();
    } finally { server.close(); await rm(profile, { recursive: true, force: true }); }
  }
  assert.deepEqual(external, [], "External requests: " + external.join(", "));
  assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
  console.log(results.map(r => "PASS " + r).join("\n"));
  console.log("PASS: five approved changes (company stays signed in / user signs in each time, R&M in page, area + reason pop-ups, day screen, header cluster)");
} finally {
  await browser.close();
}
