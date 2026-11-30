// Automatic refresh across devices (GitHub only, not realtime) against an in-memory fake GitHub.
// Two browser contexts are two devices on the same YARDHUB repository. A short test-only check
// interval (YARDHUB_AUTO_REFRESH_INTERVAL_MS) replaces the 0.5 s default.
//  - device A adds an area preset, a downtime entry and a GATELOG visit; device B shows each within
//    about one interval without anyone pressing refresh;
//  - an unchanged branch costs one conditional ref request (304), no data read and no re-render;
//  - a hidden tab stops checking and checks again as soon as it is visible;
//  - while B is typing in an open form, or has a local change that did not sync, nothing is applied,
//    nothing is overwritten and no confirm() appears; it applies once B is done;
//  - automatic refresh never disables, spins or relabels the refresh icons;
//  - this device's own writes do not cause a reload of itself;
//  - R&M (own page) picks up a machine registered by another device.
// Env: DIST (default dist).
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage, rmFrame, frameView } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve(process.env.DIST || "dist");
const REPO = "YARDHUB-APP-DATA", TOKEN = "auto-refresh-token", PIN = "2468";
const INTERVAL = 700, WITHIN = INTERVAL * 2 + 6000; // one interval + a margin for the reload itself
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml" };
const gh = createFakeGitHubMulti();
gh.addRepository(REPO);
gh.addToken(TOKEN, { repos: [REPO], contents: "write" });

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const file = path.resolve(root, "." + pathname);
    if (!file.startsWith(root + path.sep)) throw new Error("outside");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(body);
  } catch { res.writeHead(404); res.end("Not found"); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const errors = [], external = [];

async function device(name) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(ms => {
    window.YARDHUB_GITHUB_AUTO_REFRESH_INTERVAL_MS = ms;
    window.YARDHUB_AUTO_REFRESH_INTERVAL_MS = ms;
    window.__confirms = 0; window.__busyMarks = [];
    window.confirm = () => { window.__confirms++; return true; };
    // Record any spin / disable / relabel of a refresh icon that happens while no manual refresh runs.
    new MutationObserver(list => { for (const m of list) { const el = m.target; if (!el.matches?.("[data-yardhub-refresh],#rmRefreshBtn") || window.__manual) continue; if (el.disabled || el.getAttribute("aria-busy") === "true" || el.classList.contains("is-refreshing") || /REFRESHING/.test(el.textContent)) window.__busyMarks.push(el.id + ":" + m.attributeName); } })
      .observe(document, { subtree: true, attributes: true, childList: true, characterData: true, attributeFilter: ["disabled", "aria-busy", "class"] });
  }, INTERVAL);
  const page = await context.newPage();
  const log = [];
  page.on("pageerror", e => errors.push(name + ": " + e.message));
  page.on("request", r => { const h = new URL(r.url()).host; if (!["127.0.0.1:" + server.address().port, "api.github.com", "github-native.invalid"].includes(h) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) external.push(r.url()); });
  const control = { blockWrites: false };
  await page.route("https://api.github.com/**", async route => {
    const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
    const headers = await req.allHeaders();
    if (control.blockWrites && req.method() !== "GET") { log.push("BLOCKED " + req.method() + " " + new URL(req.url()).pathname); await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "Service unavailable (test)" }) }); return; }
    const result = gh.handle(req.method(), req.url(), body, headers);
    log.push(req.method() + " " + decodeURIComponent(new URL(req.url()).pathname) + " " + result.status);
    await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
  });
  page.on("dialog", d => { errors.push(name + ": unexpected dialog " + d.type() + " " + d.message()); d.accept(); });
  return { name, context, page, log, control };
}
async function signIn(dev, bootstrap) {
  const { page } = dev;
  await page.goto(base + "/index.html", { waitUntil: "networkidle" });
  await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
  await page.click('#yardhub-github-connect-form button[type="submit"]');
  if (bootstrap) {
    await page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 30000 });
    await page.click("#firstDevBootstrapPanel summary");
    await page.fill("#devBootstrapPin", PIN); await page.fill("#devBootstrapPinConfirm", PIN);
    await page.click("#initialiseDevBtn");
    await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
  }
  await page.locator("#centralUsername").waitFor({ state: "visible", timeout: 30000 });
  await page.waitForFunction(() => [...document.querySelectorAll("#centralUsername option")].some(o => o.value === "DEV"), null, { timeout: 30000 });
  await page.selectOption("#centralUsername", "DEV");
  for (const digit of PIN) await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
  await page.click("#unlockBtn");
  await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  await page.waitForFunction(() => window.YardHubAutoRefresh?.running === true, null, { timeout: 30000 });
}
const toHub = async ({ page }) => { await page.goto(base + "/index.html", { waitUntil: "networkidle" }); await signInAgainIfAsked(page); await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 }); await page.waitForFunction(() => window.YardHubAutoRefresh?.running === true, null, { timeout: 30000 }); };
const openDowntime = async ({ page }) => { await page.click("#launchDowntimeBtn"); await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(400); };
const openSettingsAreas = async ({ page }) => {
  await page.evaluate(() => { document.querySelector('.shell .nav[data-view="settings"]').click(); document.querySelector("details.nav-menu").open = false; });
  await page.locator('[data-settings-open="areas"]').click();
};
// Day to Day (weekly) view, where the downtime entries are.
const showDay = ({ page }) => page.evaluate(() => { document.querySelector('.shell .nav[data-view="weekly"]').click(); document.querySelector("details.nav-menu").open = false; });
const stats = ({ page }) => page.evaluate(() => ({ ...window.YardHubAutoRefresh.stats }));
const timed = async (label, fn) => { const t = Date.now(); await fn(); const ms = Date.now() - t; console.log("  " + label + ": " + ms + " ms"); return ms; };
const fullReads = lines => lines.filter(l => /^GET .*\/contents\//.test(l) || /^GET .*\/git\/(trees|blobs)\//.test(l));
const refChecks = lines => lines.filter(l => /^GET .*\/git\/ref\/heads\//.test(l));

try {
  const A = await device("A"), B = await device("B");
  await signIn(A, true);
  await signIn(B, false);
  await openDowntime(A); await openDowntime(B);

  // 1. Area preset written on A appears on B (Settings list) without a refresh press.
  await openSettingsAreas(A);
  await A.page.fill("#newAreaPreset", "AUTO AREA ONE"); await A.page.click("#addAreaPresetBtn");
  await A.page.waitForFunction(() => /Added area AUTO AREA ONE/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 });
  await timed("area preset A → B", () => B.page.waitForFunction(() => /AUTO AREA ONE/.test(document.getElementById("areaPresetAdminList")?.textContent || ""), null, { timeout: WITHIN }));
  await showDay(A);

  // 2. Downtime entry written on A appears on B (Day to Day list and summary).
  const aBefore = await stats(A);
  await A.page.click("#addEntry");
  await A.page.fill("#areaManual", "AUTO AREA ONE"); await A.page.fill("#reasonManual", "AUTO REASON BELT");
  await A.page.fill("#durationHours", "0"); await A.page.fill("#durationMinutes", "25");
  await A.page.click("#saveEntry");
  await A.page.waitForFunction(() => /AUTO REASON BELT/.test(document.body.innerText), null, { timeout: 30000 });
  await timed("downtime entry A → B", () => B.page.waitForFunction(() => /AUTO REASON BELT/.test(document.querySelector("main,.shell,body").innerText), null, { timeout: WITHIN }));
  // A's own write did not make A reload itself.
  await A.page.waitForTimeout(INTERVAL * 3);
  const aStats = await stats(A);
  assert.ok(aStats.ownWrites > aBefore.ownWrites, "A recognised its own commits " + JSON.stringify(aStats));
  assert.equal(aStats.applies, aBefore.applies, "A never reloaded because of its own writes " + JSON.stringify(aStats));

  // 3. Unchanged branch: conditional ref checks only (304), no data read, no re-render.
  await B.page.evaluate(() => { window.__renders = 0; new MutationObserver(() => window.__renders++).observe(document.getElementById("areaPresetAdminList") || document.body, { childList: true, subtree: true }); window.__lastSync = document.getElementById("lastSync")?.textContent; });
  const before = { a: A.log.length, b: B.log.length, stats: await stats(B) };
  await B.page.waitForTimeout(INTERVAL * 5);
  const idleB = B.log.slice(before.b), idleA = A.log.slice(before.a), afterIdle = await stats(B);
  assert.deepEqual(fullReads(idleB), [], "B read no data on an unchanged branch: " + idleB.join(" | "));
  assert.deepEqual(fullReads(idleA), [], "A read no data on an unchanged branch: " + idleA.join(" | "));
  assert.ok(refChecks(idleB).length >= 3 && refChecks(idleB).every(l => / 304$/.test(l)), "B made conditional ref checks answered 304: " + idleB.join(" | "));
  assert.equal(idleB.length, refChecks(idleB).length, "nothing but ref checks while idle");
  assert.equal(afterIdle.applies, before.stats.applies, "no reload while idle");
  assert.deepEqual(await B.page.evaluate(() => ({ renders: window.__renders, lastSync: document.getElementById("lastSync")?.textContent === window.__lastSync })), { renders: 0, lastSync: true }, "no re-render and lastSync untouched while idle");

  // 4. Hidden tab stops the fast interval; showing it checks immediately.
  const setVisibility = (page, state) => page.evaluate(s => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => s }); Object.defineProperty(document, "hidden", { configurable: true, get: () => s === "hidden" }); document.dispatchEvent(new Event("visibilitychange")); }, state);
  await setVisibility(B.page, "hidden");
  await B.page.waitForFunction(() => window.YardHubAutoRefresh?.busy !== true && window.YardHubAutoRefresh?.scheduled === false, null, { timeout: 15000 });
  const hiddenFrom = B.log.length;
  await B.page.waitForTimeout(INTERVAL * 5);
  assert.equal(refChecks(B.log.slice(hiddenFrom)).length, 0, "hidden tab made no checks: " + B.log.slice(hiddenFrom).join(" | "));
  assert.equal(await B.page.evaluate(() => window.YardHubAutoRefresh.scheduled), false, "no timer while hidden");
  await openSettingsAreas(A);
  await A.page.fill("#newAreaPreset", "AUTO AREA HIDDEN"); await A.page.click("#addAreaPresetBtn");
  await A.page.waitForFunction(() => /Added area AUTO AREA HIDDEN/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 });
  const shownAt = Date.now();
  await setVisibility(B.page, "visible");
  await B.page.waitForFunction(() => /AUTO AREA HIDDEN/.test(document.getElementById("areaPresetAdminList")?.textContent || ""), null, { timeout: WITHIN });
  console.log("  visible again → change shown: " + (Date.now() - shownAt) + " ms");

  // 5. B is typing in an open entry form: nothing applied, nothing lost; applied once B is done.
  await showDay(B);
  await B.page.click("#addEntry");
  await B.page.fill("#areaManual", "B TYPING AREA"); await B.page.focus("#reasonManual"); await B.page.keyboard.type("B HALF TYPED");
  await A.page.fill("#newAreaPreset", "AUTO AREA WHILE EDITING"); await A.page.click("#addAreaPresetBtn");
  await A.page.waitForFunction(() => /Added area AUTO AREA WHILE EDITING/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 });
  const editStats = await stats(B);
  await B.page.waitForTimeout(INTERVAL * 5);
  const whileEditing = await B.page.evaluate(() => ({ open: document.getElementById("entryModal").classList.contains("show"), area: document.getElementById("areaManual").value, reason: document.getElementById("reasonManual").value, list: document.getElementById("areaPresetAdminList")?.textContent || "" }));
  assert.equal(whileEditing.open, true, "entry form stays open"); assert.equal(whileEditing.area, "B TYPING AREA"); assert.equal(whileEditing.reason, "B HALF TYPED");
  assert.doesNotMatch(whileEditing.list, /AUTO AREA WHILE EDITING/, "not applied while B is editing");
  assert.ok((await stats(B)).deferred > editStats.deferred, "change deferred while editing");
  await B.page.click("#cancelEntry");
  await timed("applied after B closed the form", () => B.page.waitForFunction(() => /AUTO AREA WHILE EDITING/.test(document.getElementById("areaPresetAdminList")?.textContent || ""), null, { timeout: WITHIN }));

  // 6. GATELOG visit recorded on A appears in B's GATELOG register.
  await toHub(A); await toHub(B);
  for (const dev of [A, B]) { await dev.page.click("#launchGatelogBtn"); await dev.page.locator("#gatelogNewVisit").waitFor({ state: "visible", timeout: 30000 }); }
  await B.page.waitForTimeout(600);
  await A.page.click("#gatelogNewVisit"); await A.page.click('[data-screen="new-customer"]');
  await A.page.fill("#gatelogFormName", "AUTO CUSTOMER LTD"); await A.page.fill("#gatelogFormReg", "AR26 AUT");
  const waste = A.page.locator('#gatelogVisitForm input[name="wasteTypes"]');
  if (await waste.count()) await waste.first().check(); else await A.page.fill("#gatelogExtraWaste", "MIXED");
  await A.page.click('#gatelogVisitForm [type="submit"]');
  await A.page.waitForFunction(() => /AR26 AUT/.test(document.getElementById("gatelogWorkspace")?.innerText || ""), null, { timeout: 30000 });
  await timed("GATELOG visit A → B", () => B.page.waitForFunction(() => /AR26 AUT/.test(document.getElementById("gatelogWorkspace")?.innerText || ""), null, { timeout: WITHIN }));
  assert.equal(await B.page.locator("#gatelogNewVisit").isVisible(), true, "B still on GATELOG after the automatic reload");

  // 7. Local change that did not sync on B: never overwritten, never a confirm().
  await toHub(B); await openDowntime(B);
  B.control.blockWrites = true;
  await B.page.click("#addEntry");
  await B.page.fill("#areaManual", "B LOCAL AREA"); await B.page.fill("#reasonManual", "B UNSYNCED REASON");
  await B.page.fill("#durationHours", "0"); await B.page.fill("#durationMinutes", "5");
  await B.page.click("#saveEntry");
  await B.page.waitForFunction(() => /B UNSYNCED REASON/.test(document.body.innerText), null, { timeout: 30000 });
  await B.page.waitForFunction(() => /FAILED|NOT SAVED|RETRY|ERROR/i.test(document.getElementById("cloudStatus")?.textContent || ""), null, { timeout: 30000 }).catch(() => {});
  await toHub(A); await openDowntime(A); await openSettingsAreas(A);
  await A.page.fill("#newAreaPreset", "AUTO AREA AFTER FAIL"); await A.page.click("#addAreaPresetBtn");
  await A.page.waitForFunction(() => /Added area AUTO AREA AFTER FAIL/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 });
  await B.page.waitForTimeout(INTERVAL * 6);
  const unsynced = await B.page.evaluate(() => ({ text: document.body.innerText, list: document.getElementById("areaPresetAdminList")?.textContent || "", confirms: window.__confirms, status: document.getElementById("cloudStatus")?.textContent }));
  assert.match(unsynced.text, /B UNSYNCED REASON/, "unsynced entry still on B");
  assert.doesNotMatch(unsynced.list, /AUTO AREA AFTER FAIL/, "remote change not applied over an unsynced change");
  assert.equal(unsynced.confirms, 0, "automatic refresh never asks to discard");
  assert.ok(B.log.some(l => l.startsWith("BLOCKED")), "B's save really failed (writes blocked)");
  console.log("  B status with the unsynced change: " + unsynced.status);
  B.control.blockWrites = false;

  // 8. Icons were never disabled, spun or relabelled by automatic refresh on either device.
  for (const dev of [A, B]) assert.deepEqual(await dev.page.evaluate(() => window.__busyMarks), [], dev.name + ": refresh icons untouched by automatic refresh");

  // 9. R&M (own page) picks up a machine registered by another device.
  await toHub(A); await toHub(B);
  const rmOf = new Map();
  for (const dev of [A, B]) {
    const frame = await openRmInPage(dev.page); // R&M opens in the page, no navigation
    rmOf.set(dev, frame);
    await frame.waitForFunction(() => window.YardHubAutoRefresh?.running === true, null, { timeout: 30000 });
  }
  const rmB = rmOf.get(B);
  await rmB.click('#machineGrid .machine-card[data-machine="FORKLIFT"]');
  await rmB.waitForFunction(() => /No machines are registered|registered/i.test(document.body.innerText), null, { timeout: 30000 });
  const added = await A.page.evaluate(async () => {
    const r = await fetch(window.REPAIR_MAINTENANCE_API || "https://github-native.invalid/functions/v1/repair-maintenance-api", { method: "POST", headers: { "Content-Type": "application/json", apikey: window.DOWNTIME_CENTRAL_API_KEY || "", "x-downtime-session": window.DowntimeCentral?.session?.token || "" }, body: JSON.stringify({ action: "asset-add", machineType: "FORKLIFT", name: "AUTO FORKLIFT 7", makeModel: "AUTO FORKLIFT 7", assetCode: "AF-7" }) });
    return { status: r.status, body: await r.text() };
  });
  assert.ok(added.status >= 200 && added.status < 300, "device A registered a machine " + added.body);
  await timed("R&M machine A → B", () => rmB.waitForFunction(() => [...document.querySelectorAll("#machineAssetSelect option")].some(o => /AUTO FORKLIFT 7/.test(o.textContent)), null, { timeout: WITHIN }));
  assert.deepEqual(await rmB.evaluate(() => window.__busyMarks), [], "R&M refresh icon untouched by automatic refresh");

  // Logout stops the watcher.
  await toHub(B);
  await B.page.click("#yardHubLogoutBtn");
  await B.page.waitForFunction(() => window.YardHubAutoRefresh?.running === false, null, { timeout: 15000 });
  const loggedOut = B.log.length; await B.page.waitForTimeout(INTERVAL * 4);
  assert.equal(refChecks(B.log.slice(loggedOut)).length, 0, "no checks after logout");

  assert.deepEqual(external, [], "External requests: " + external.join(", "));
  assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
  console.log("PASS: YARDHUB automatic refresh — area preset, downtime entry, GATELOG visit and R&M machine reach the other device; 304-only idle; hidden pause; no overwrite, confirm or icon spin");
} finally {
  await browser.close(); server.close();
}
