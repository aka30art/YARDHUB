// UI polish regression (Day to Day daily setup removed, weekly summary layout, hub-wide refresh)
// against an in-memory fake GitHub. No real GitHub account, token or repository is used.
//  - the LOCK DAILY SETUP area (date / plant start / plant finish / break / lock / unlock) is gone
//    from Day to Day, while day tabs and OPERATOR ON DUTY stay;
//  - new days still take start / finish / break from the Settings shift schedule (blankDay);
//  - a day that is already locked stays locked and render() does not throw without the old fields;
//  - weekly table columns: Day, Downtime, Downtime %, Running %, Date implemented, Plant start,
//    Plant finish, Operator; on a 390px phone the first three headers are not clipped;
//  - Export Daily PDF is full width on one line (not in the 40px arrow column);
//  - every module has a refresh control that reloads central data from GitHub and the module's own
//    entries (DOWNTIME hero + menu, GATELOG, Staff management, STAFF directory, R&M).
// Env: DIST (default dist).
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage, rmFrame, frameView } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve(process.env.DIST || "dist");
const REPO = "YARDHUB-APP-DATA", TOKEN = "ui-polish-token";
const BANK = "database/yardhub-primary/tables/downtime_central_bank.json";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml" };
const gh = createFakeGitHubMulti();
gh.addRepository(REPO);
gh.addToken(TOKEN, { repos: [REPO], contents: "write" });
// Another device changes a database table file directly in the GitHub repository.
// Data-neutral edits still change the file bytes (trailing whitespace), so GitHub has a new blob.
let remoteEdits = 0;
function remoteEditTable(table, mutate) {
  const url = "https://api.github.com/repos/" + gh.owner + "/" + REPO + "/contents/database/yardhub-primary/tables/" + table + ".json";
  const headers = { authorization: "Bearer " + TOKEN };
  const current = JSON.parse(gh.handle("GET", url, null, headers).body);
  const doc = JSON.parse(Buffer.from(current.content, "base64").toString("utf8"));
  mutate(doc.rows);
  const put = gh.handle("PUT", url, { message: "remote edit " + table, sha: current.sha, content: Buffer.from(JSON.stringify(doc) + " ".repeat(++remoteEdits)).toString("base64") }, headers);
  assert.ok(put.status === 200, "remote edit committed " + put.body);
}
// Another device changes the central DOWNTIME data directly in the GitHub repository.
function remoteEditBank(mutate) {
  const url = "https://api.github.com/repos/" + gh.owner + "/" + REPO + "/contents/" + BANK;
  const headers = { authorization: "Bearer " + TOKEN };
  const current = JSON.parse(gh.handle("GET", url, null, headers).body);
  const doc = JSON.parse(Buffer.from(current.content, "base64").toString("utf8"));
  mutate(doc.rows[0].payload);
  const put = gh.handle("PUT", url, { message: "remote edit", sha: current.sha, content: Buffer.from(JSON.stringify(doc)).toString("base64") }, headers);
  assert.ok(put.status === 200, "remote edit committed " + put.body);
}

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
const REMOVED = ["dayDate", "plantStart", "plantStop", "breakExcluded", "lockStartBtn", "unlockStartBtn", "startLockStatus"];
const WEEK_HEAD = ["Day", "Downtime", "Downtime %", "Running %", "Date implemented", "Plant start", "Plant finish", "Operator"];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  // This file checks the refresh buttons and layout. Automatic refresh is covered by
  // tests/yardhub-auto-refresh-e2e.mjs; do not let its 0.5 s apply race these assertions.
  await context.addInitScript(() => {
    window.YARDHUB_GITHUB_AUTO_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
    window.YARDHUB_AUTO_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => { const h = new URL(r.url()).host; if (!["127.0.0.1:" + server.address().port, "api.github.com", "github-native.invalid"].includes(h) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) external.push(r.url()); });
  await page.route("https://api.github.com/**", async route => {
    const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
    const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
    await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
  });
  page.on("dialog", d => d.accept());
  await page.goto(base + "/index.html", { waitUntil: "networkidle" });
  await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
  await page.click('#yardhub-github-connect-form button[type="submit"]');
  await page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 30000 });
  await page.click("#firstDevBootstrapPanel summary");
  await page.fill("#devBootstrapPin", "2468"); await page.fill("#devBootstrapPinConfirm", "2468");
  await page.click("#initialiseDevBtn");
  await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
  await page.selectOption("#centralUsername", "DEV");
  for (const digit of "2468") await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
  await page.click("#unlockBtn");
  await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  await page.waitForTimeout(800);
  const toHub = async () => { await page.goto(base + "/index.html", { waitUntil: "networkidle" }); await signInAgainIfAsked(page); await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(600); };
  const openDowntime = async () => { await page.click("#launchDowntimeBtn"); await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(500); };
  const ghReads = () => gh.log.length;
  const readsSince = n => gh.log.slice(n).map(e => e.method + " " + decodeURIComponent(e.path));
  // Click a refresh control and wait until it is idle again; returns the GitHub calls it made.
  const refreshWith = async (selector, target = page) => {
    const before = ghReads();
    await target.locator(selector).click();
    await target.waitForFunction(sel => { const b = document.querySelector(sel); return b && !b.disabled && b.getAttribute("aria-busy") !== "true"; }, selector, { timeout: 30000 });
    await page.waitForTimeout(300);
    return readsSince(before);
  };

  // 1. Day to Day: lock panel removed, day tabs and operator on duty kept.
  for (const [label, viewport] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]]) {
    await page.setViewportSize(viewport);
    await toHub(); await openDowntime();
    await page.evaluate(() => { document.querySelector("details.day-setup").open = true; });
    const dayToDay = await page.evaluate(ids => {
      const panel = document.querySelector(".day-setup-panel");
      return { present: ids.filter(id => document.getElementById(id)), fields: !!panel.querySelector(".day-setup-fields,.day-lock-actions,.day-setup-hint"), text: panel.textContent, tabs: document.querySelectorAll("#dayTabs .day,#dayTabs button").length, operator: !!panel.querySelector("#openDailyOperator") };
    }, REMOVED);
    assert.deepEqual(dayToDay.present, [], label + ": daily setup controls still in the page");
    assert.equal(dayToDay.fields, false, label + ": daily setup block still in Day to Day");
    assert.doesNotMatch(dayToDay.text, /LOCK DAILY SETUP|Date implemented|Plant start|Break excluded|Shift settings|editable until locked/i);
    assert.equal(dayToDay.tabs, 6, label + ": six day tabs");
    assert.equal(dayToDay.operator, true, label + ": OPERATOR ON DUTY kept");
    // PLANT ON/OFF is disabled and hidden on request, even for DEV (who holds canControlPlantPower).
    const plant = await page.evaluate(() => { const b = document.getElementById("plantOperatorToggle"), w = document.getElementById("plantStatusControls"); return { exists: !!b && !!w, disabled: b?.disabled, wrapShown: !!w && getComputedStyle(w).display !== "none" && w.getBoundingClientRect().height > 0, onclick: typeof b?.onclick }; });
    assert.equal(plant.exists, true, label + ": plant control markup kept");
    assert.equal(await page.locator("#plantOperatorToggle").isVisible(), false, label + ": PLANT ON/OFF hidden");
    assert.deepEqual({ disabled: plant.disabled, wrapShown: plant.wrapShown, onclick: plant.onclick }, { disabled: true, wrapShown: false, onclick: "object" }, label + ": PLANT ON/OFF disabled with no click handler " + JSON.stringify(plant));
  }
  // Plant Overview (test mode, authorised QA operator): TURN PLANT ON/OFF hidden, disabled and inert;
  // the read-only PLANT STATUS lamp and note stay.
  {
    const overview = await context.newPage();
    await overview.goto(base + "/plant-overview-preview.html?test=1&operator=QA", { waitUntil: "load" });
    await overview.waitForTimeout(300);
    const before = await overview.locator("#plantLabel").textContent();
    const toggle = await overview.evaluate(() => { const b = document.getElementById("plantToggle"); return { hidden: b.hidden, disabled: b.disabled }; });
    assert.equal(await overview.locator("#plantToggle").isVisible(), false, "Plant Overview: TURN PLANT ON/OFF hidden");
    assert.deepEqual(toggle, { hidden: true, disabled: true }, "Plant Overview: TURN PLANT ON/OFF disabled");
    await overview.evaluate(() => document.getElementById("plantToggle").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    assert.equal(await overview.locator("#plantLabel").textContent(), before, "Plant Overview: a click does not change plant status");
    assert.equal(await overview.locator("#plantLamp").isVisible(), true, "Plant Overview: PLANT STATUS lamp kept");
    assert.match(await overview.locator("#plantControlNote").textContent(), /STATUS VIEW · READ ONLY/);
    await overview.close();
  }

  // 2. Settings shift schedule still supplies new days; a locked day stays locked with its stored
  //    times (also after the next save); render never throws without the old fields.
  const weekKeys = await page.evaluate(() => { const t = new Date(), m = new Date(t.getFullYear(), t.getMonth(), t.getDate()); m.setDate(m.getDate() - (m.getDay() + 6) % 7); const f = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); const n = new Date(m); n.setDate(n.getDate() + 7); return { current: f(m), next: f(n) }; });
  remoteEditBank(p => {
    const app = p.appData; app.weeks = app.weeks || {};
    app.shiftSchedule = { ...(app.shiftSchedule || {}), Monday: { start: "05:45", machine: "06:00", stop: "14:15", break1: 15, break2: 20 } };
    delete app.weeks[weekKeys.next];
    // The week as another device would have stored it (standard shift, Monday locked with its own times).
    const std = [["06:30", "16:00", 75], ["06:30", "16:00", 75], ["06:30", "16:00", 75], ["06:30", "16:00", 75], ["06:30", "16:00", 75], ["07:30", "12:45", 20]];
    const week = app.weeks[weekKeys.current] || (app.weeks[weekKeys.current] = { days: std.map(([start, stop, breakMinutes], i) => { const d = new Date(weekKeys.current + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + i); return { date: d.toISOString().slice(0, 10), start, stop, machineStart: "", breakMinutes, startLocked: false, entries: [], dailyTasksDone: [] }; }) });
    Object.assign(week.days[0], { startLocked: true, startLockedAt: "29/11/2026, 07:00:00", start: "06:10", stop: "15:50" });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.click("#downtimeRefreshBtn");
  await page.waitForFunction(() => !document.getElementById("downtimeRefreshBtn").disabled && /06:10/.test(document.querySelector("#weekBody tr")?.textContent || ""), null, { timeout: 30000 });
  const lockedRow = await page.locator("#weekBody tr").first().textContent();
  assert.match(lockedRow, /06:10/); assert.match(lockedRow, /15:50/);
  await page.evaluate(() => { document.querySelector("details.weekly-collapse").open = true; document.querySelector("details.day-setup").open = true; });
  await page.click("#nextWeek"); await page.waitForTimeout(300);
  const nextMonday = await page.locator("#weekBody tr").first().textContent();
  assert.match(nextMonday, /05:45/, "new day takes plant start from the Settings shift schedule: " + nextMonday);
  assert.match(nextMonday, /14:15/, "new day takes plant finish from the Settings shift schedule");
  await page.locator("#dayTabs > *").first().click(); await page.waitForTimeout(200);
  assert.equal((await page.locator("#breakExcludedStat").textContent()).trim(), "00h 35m", "new day takes the break from the Settings shift schedule");
  await page.click("#prevWeek"); await page.waitForTimeout(300);
  // A later save keeps the lock and the stored times of the locked day.
  await page.click("details.nav-menu > summary");
  await page.locator('.shell .nav[data-view="settings"]').click();
  await page.locator('[data-settings-open="areas"]').click();
  await page.fill("#newAreaPreset", "POLISH AREA"); await page.click("#addAreaPresetBtn");
  await page.waitForFunction(() => /Added area POLISH AREA/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 });
  const savedDay = JSON.parse(gh.readFile(REPO, BANK)).rows[0].payload.appData.weeks[weekKeys.current].days[0];
  assert.deepEqual({ startLocked: savedDay.startLocked, startLockedAt: savedDay.startLockedAt, start: savedDay.start, stop: savedDay.stop }, { startLocked: true, startLockedAt: "29/11/2026, 07:00:00", start: "06:10", stop: "15:50" }, "locked day unchanged after a save");
  // Settings sub-pages only offer BACK TO SETTINGS; BACK TO DOWNTIME returns from the settings hub.
  await page.click("#settingsPanelAreas [data-settings-back]"); await page.waitForTimeout(200);
  await page.click("#returnMainMenu"); await page.waitForTimeout(300);
  assert.deepEqual(errors, [], "render() without the daily setup fields: " + errors.join(" | "));

  // 3. Weekly summary: column order, daily PDF button, phone visibility.
  for (const [label, viewport] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]]) {
    await page.setViewportSize(viewport);
    await toHub(); await openDowntime();
    await page.evaluate(() => { document.querySelector("details.weekly-collapse").open = true; });
    await page.locator(".unified-weekly-panel").scrollIntoViewIfNeeded();
    const weekly = await page.evaluate(() => {
      const r = el => el.getBoundingClientRect();
      const wrap = document.querySelector(".weekly-table-wrap"), controls = document.querySelector(".weekly-controls");
      const daily = document.getElementById("exportDailyBtn"), weeklyBtn = document.getElementById("exportBtn");
      const lh = parseFloat(getComputedStyle(daily).lineHeight) || 16;
      const ths = [...document.querySelectorAll(".weekly-table-wrap thead th")];
      return {
        head: ths.map(th => th.textContent.trim()),
        hidden: ths.filter(th => getComputedStyle(th).display === "none").map(th => th.textContent.trim()),
        cells: [...document.querySelectorAll("#weekBody tr:first-child td")].length,
        firstThreeInside: ths.slice(0, 3).every(th => r(th).right <= r(wrap).right + 0.5 && r(th).left >= r(wrap).left - 0.5),
        dailyW: r(daily).width, controlsW: r(controls).width, weeklyW: r(weeklyBtn).width,
        dailyLines: Math.round((daily.scrollHeight - parseFloat(getComputedStyle(daily).paddingTop) - parseFloat(getComputedStyle(daily).paddingBottom)) / lh),
        dailyAbove: r(daily).bottom <= r(weeklyBtn).top + 1, dailyHandler: typeof daily.onclick === "function", weeklyHandler: typeof weeklyBtn.onclick === "function",
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.deepEqual(weekly.head, WEEK_HEAD, label + ": weekly column order");
    assert.deepEqual(weekly.hidden, [], label + ": no weekly column hidden");
    assert.equal(weekly.cells, 8, label + ": eight cells per weekly row");
    assert.equal(weekly.firstThreeInside, true, label + ": Day, Downtime, Downtime % visible without scrolling");
    assert.ok(Math.abs(weekly.dailyW - weekly.controlsW) <= 1 && Math.abs(weekly.weeklyW - weekly.controlsW) <= 1, label + ": both export buttons full width " + JSON.stringify(weekly));
    assert.equal(weekly.dailyLines, 1, label + ": Export Daily PDF on one line " + JSON.stringify(weekly));
    assert.equal(weekly.dailyAbove, true); assert.equal(weekly.dailyHandler, true); assert.equal(weekly.weeklyHandler, true);
    assert.ok(weekly.overflow <= 1, label + ": page does not scroll sideways");
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await toHub(); await openDowntime();

  // 4. Refresh: DOWNTIME hero icon and menu REFRESH DATA reload central data and notify every module.
  await page.evaluate(() => { window.__refreshEvents = 0; window.addEventListener("yardhub:manual-refresh", e => { if (!e.detail?.auto) window.__refreshEvents++; }); });
  const icons = await page.evaluate(() => [...document.querySelectorAll("[data-yardhub-refresh]")].map(b => ({ id: b.id, name: b.getAttribute("aria-label") })));
  assert.ok(icons.some(i => i.id === "downtimeRefreshBtn" && i.name === "Refresh WS PILOT data"), "DOWNTIME hero refresh icon " + JSON.stringify(icons));
  // The icon box keeps its size (46px desktop); the word REFRESH sits underneath it, outside the box.
  const heroIcon = await page.evaluate(() => { const btn = document.getElementById("downtimeRefreshBtn"), b = btn.getBoundingClientRect(), m = document.querySelector("details.nav-menu>summary").getBoundingClientRect(), svg = btn.querySelector("svg").getBoundingClientRect(), word = btn.querySelector(".downtime-hero-word"), wr = word?.getBoundingClientRect(); return { w: b.width, h: b.height, svgW: svg.width, svgH: svg.height, sameRow: Math.abs(b.top - m.top) < 2, leftOfMenu: b.right <= m.left, word: word?.textContent, wordBelow: !!wr && wr.height > 0 && wr.top >= b.bottom - 1 }; });
  assert.ok(heroIcon.w === 46 && heroIcon.h === 46 && heroIcon.sameRow && heroIcon.leftOfMenu, "hero refresh icon sits with the menu/home icons " + JSON.stringify(heroIcon));
  assert.ok(heroIcon.svgW >= 22 && heroIcon.svgH >= 22, "refresh icon not shrunk " + JSON.stringify(heroIcon));
  assert.ok(heroIcon.word === "REFRESH" && heroIcon.wordBelow, "REFRESH word under the icon " + JSON.stringify(heroIcon));
  remoteEditBank(p => { p.appData.areas = ["REMOTE AREA ONE"]; });
  let calls = await refreshWith("#downtimeRefreshBtn");
  assert.ok(calls.some(c => c.includes("downtime_central_bank")), "hero icon reads the central bank: " + calls.join(" | "));
  assert.match(await page.evaluate(() => document.getElementById("areaPresetAdminList")?.textContent || ""), /REMOTE AREA ONE/, "hero icon loaded the remote change");
  assert.equal(await page.evaluate(() => window.__refreshEvents), 1, "hero icon notified every module");
  remoteEditBank(p => { p.appData.areas = ["REMOTE AREA TWO"]; });
  await page.click("details.nav-menu > summary");
  calls = await refreshWith("#manualRefreshBtn");
  assert.match(await page.evaluate(() => document.getElementById("areaPresetAdminList")?.textContent || ""), /REMOTE AREA TWO/, "menu REFRESH DATA loaded the remote change");
  assert.equal(await page.evaluate(() => window.__refreshEvents), 2, "menu REFRESH DATA now notifies every module");
  assert.match(await page.locator("#manualRefreshBtn").textContent(), /REFRESH DATA/);
  assert.match(await page.locator("#lastSync").textContent(), /Last successful refresh/);

  // Section pages (WEEKLY Reports, Settings) keep the same header: refresh, menu and home all visible,
  // refresh still left of the menu, and BACK TO DOWNTIME returns to the day screen.
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 1000 });
    for (const view of ["settings", "reports"]) {
      if (!(await page.evaluate(() => document.querySelector("details.nav-menu").open))) await page.click("details.nav-menu > summary");
      await page.locator('.shell .nav[data-view="' + view + '"]').click(); await page.waitForTimeout(300);
      const placed = await page.evaluate(() => { const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== "none"; const b = document.getElementById("downtimeRefreshBtn"), m = document.querySelector("details.nav-menu>summary"), h = document.getElementById("backToYardHub"); return { section: document.body.classList.contains("section-page-open"), refresh: vis(b), menu: vis(m), home: vis(h), leftOfMenu: b.getBoundingClientRect().right <= m.getBoundingClientRect().left, menuLeftOfHome: m.getBoundingClientRect().right <= h.getBoundingClientRect().left, sameRow: Math.abs(b.getBoundingClientRect().top - h.getBoundingClientRect().top) < 2 }; });
      assert.deepEqual(placed, { section: true, refresh: true, menu: true, home: true, leftOfMenu: true, menuLeftOfHome: true, sameRow: true }, width + "px " + view + ": header keeps refresh, menu and home " + JSON.stringify(placed));
      await page.click("#returnMainMenu"); await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.querySelector(".view.active")?.id), "weekly", width + "px: BACK TO DOWNTIME from " + view + " goes to the day screen");
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  // GATELOG: icon in the hero actions; reloads central data and GATELOG entries from GitHub.
  await toHub();
  await page.click("#launchGatelogBtn"); await page.locator("#gatelogRefreshBtn").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(800);
  remoteEditBank(p => { p.appData.areas = ["REMOTE AREA THREE"]; });
  // Another device also changes a GATELOG table. GitHub reads are incremental (only table files
  // whose Git blob changed are downloaded again), so the refresh must re-read exactly that table
  // and re-render GATELOG from it.
  remoteEditTable("gatelog_customers", rows => { rows.push({ id: "remote-customer-1", customer_name: "REMOTE CUSTOMER", active: true, created_at: new Date().toISOString() }); });
  await page.evaluate(() => { window.__gatelogBtnBefore = document.getElementById("gatelogRefreshBtn"); });
  calls = await refreshWith("#gatelogRefreshBtn");
  assert.ok(calls.some(c => c.includes("downtime_central_bank")), "GATELOG icon reads the central bank");
  assert.ok(calls.some(c => /tables\/gatelog_customers\.json/.test(c)), "GATELOG icon reloads the changed GATELOG entries from GitHub: " + calls.join(" | "));
  assert.equal(await page.evaluate(() => document.getElementById("gatelogRefreshBtn") !== window.__gatelogBtnBefore), true, "GATELOG re-rendered from the reloaded entries");
  assert.match(await page.evaluate(() => document.getElementById("areaPresetAdminList")?.textContent || ""), /REMOTE AREA THREE/);
  assert.equal(await page.locator("#gatelogRefreshBtn").isVisible(), true, "GATELOG refresh icon still rendered after reload");
  // GATELOG header: "HUB AUTHENTICATED AS" and the name sit on one line under the WS PILOT wordmark (same
  // place as R&M), clear of the title and the icons, and menu + home stay fully
  // inside the hero at every width; the header refresh icon only shows where it fits (above 600px),
  // otherwise REFRESH DATA is in the GATELOG main menu.
  for (const width of [320, 360, 390, 600, 760, 1440]) {
    await page.setViewportSize({ width, height: width < 700 ? 844 : 1000 });
    await page.waitForFunction(w => innerWidth === w && document.querySelector(".gatelog-hero")?.getBoundingClientRect().width > 0, width);
    await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
    const head = await page.evaluate(() => {
      const label = document.querySelector(".gatelog-session-label"), strong = label.querySelector("strong"), hero = document.querySelector(".gatelog-hero").getBoundingClientRect();
      const text = [...label.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()), range = document.createRange(); range.selectNodeContents(text);
      const shown = el => !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
      const inside = el => { const r = el.getBoundingClientRect(); return r.left >= hero.left - 1 && r.right <= hero.right + 1; };
      const icons = [document.getElementById("gatelogRefreshBtn"), document.querySelector(".gatelog-main-menu-trigger"), document.getElementById("gatelogBack")].filter(shown);
      return { lines: new Set([...range.getClientRects()].map(r => Math.round(r.top))).size, nameUnderBrand: (() => { const st = strong.getBoundingClientRect(), tx = range.getBoundingClientRect(), lb = label.getBoundingClientRect(), brand = document.querySelector(".gatelog-brand-rule").getBoundingClientRect(), h1 = document.querySelector(".gatelog-hero-title h1"), tr = document.createRange(); tr.selectNodeContents(h1); const tt = tr.getBoundingClientRect(), fs = parseFloat(getComputedStyle(h1).fontSize), firstIcon = Math.min(...icons.map(el => el.getBoundingClientRect().left)); return { sameLine: Math.abs((st.top + st.bottom) / 2 - (tx.top + tx.bottom) / 2) <= 3 && st.left >= tx.right - 1, belowWordmark: lb.top >= brand.bottom - 1 && !!label.closest(".gatelog-brand"), clearOfTitle: lb.bottom <= tt.top + fs * 0.2, clearOfIcons: lb.right <= firstIcon - 4, oneLine: lb.height <= 16 }; })(), headerRefresh: shown(document.getElementById("gatelogRefreshBtn")), iconsInside: icons.every(inside), iconCount: icons.length, heroX: [Math.round(hero.left), Math.round(hero.right)], iconX: icons.map(el => [Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().right)]), overflow: document.documentElement.scrollWidth - innerWidth };
    });
    assert.equal(head.lines, 1, width + "px: HUB AUTHENTICATED AS on one line " + JSON.stringify(head));
    assert.deepEqual(head.nameUnderBrand, { sameLine: true, belowWordmark: true, clearOfTitle: true, clearOfIcons: true, oneLine: true }, width + "px: HUB AUTHENTICATED AS + name on one line under WS PILOT, clear of the title and icons " + JSON.stringify(head));
    assert.equal(head.iconsInside, true, width + "px: header icons inside the hero " + JSON.stringify(head));
    assert.equal(head.headerRefresh, width > 600, width + "px: header refresh icon only where it fits");
    assert.ok(head.overflow <= 1, width + "px: no sideways scroll");
  }
  // CI Ubuntu has no Inter, so the declared stack falls back to DejaVu Sans (~18px wider than Inter).
  // Phones without Inter do the same. The 320px header must still keep 36px icons inside the hero.
  await page.setViewportSize({ width: 320, height: 844 });
  await page.waitForFunction(() => innerWidth === 320 && document.querySelector(".gatelog-hero")?.getBoundingClientRect().width > 0);
  await page.addStyleTag({ content: '*{font-family:"DejaVu Sans",sans-serif !important}' });
  await page.evaluate(() => document.fonts.ready.then(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const deja = await page.evaluate(() => {
    const label = document.querySelector(".gatelog-session-label"), strong = label.querySelector("strong"), hero = document.querySelector(".gatelog-hero").getBoundingClientRect();
    const text = [...label.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()), range = document.createRange(); range.selectNodeContents(text);
    const shown = el => !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
    const icons = [document.getElementById("gatelogRefreshBtn"), document.querySelector(".gatelog-main-menu-trigger"), document.getElementById("gatelogBack")].filter(shown);
    const inside = el => { const r = el.getBoundingClientRect(); return r.left >= hero.left - 1 && r.right <= hero.right + 1; };
    return {
      font: getComputedStyle(label).fontFamily,
      lines: new Set([...range.getClientRects()].map(r => Math.round(r.top))).size,
      nameUnderBrand: (() => { const st = strong.getBoundingClientRect(), tx = range.getBoundingClientRect(), lb = label.getBoundingClientRect(), brand = document.querySelector(".gatelog-brand-rule").getBoundingClientRect(), h1 = document.querySelector(".gatelog-hero-title h1"), tr = document.createRange(); tr.selectNodeContents(h1); const tt = tr.getBoundingClientRect(), fs = parseFloat(getComputedStyle(h1).fontSize), firstIcon = Math.min(...icons.map(el => el.getBoundingClientRect().left)); return { sameLine: Math.abs((st.top + st.bottom) / 2 - (tx.top + tx.bottom) / 2) <= 3 && st.left >= tx.right - 1, belowWordmark: lb.top >= brand.bottom - 1 && !!label.closest(".gatelog-brand"), clearOfTitle: lb.bottom <= tt.top + fs * 0.2, clearOfIcons: lb.right <= firstIcon - 4, oneLine: lb.height <= 16 }; })(),
      iconsInside: icons.every(inside),
      iconSize: icons.map(el => Math.round(el.getBoundingClientRect().width)),
      overflow: document.documentElement.scrollWidth - innerWidth,
      heroX: [Math.round(hero.left), Math.round(hero.right)],
      iconX: icons.map(el => [Math.round(el.getBoundingClientRect().left), Math.round(el.getBoundingClientRect().right)]),
    };
  });
  assert.match(deja.font, /DejaVu Sans/, "320px fallback font is DejaVu Sans " + JSON.stringify(deja));
  assert.equal(deja.lines, 1, "320px DejaVu: HUB AUTHENTICATED AS on one line " + JSON.stringify(deja));
  assert.deepEqual(deja.nameUnderBrand, { sameLine: true, belowWordmark: true, clearOfTitle: true, clearOfIcons: true, oneLine: true }, "320px DejaVu: name on one line under WS PILOT, clear of the title and icons " + JSON.stringify(deja));
  assert.equal(deja.iconsInside, true, "320px DejaVu: header icons inside the hero " + JSON.stringify(deja));
  assert.ok(deja.iconSize.every(s => s >= 36), "320px DejaVu: icons stay at least 36px " + JSON.stringify(deja));
  assert.ok(deja.overflow <= 1, "320px DejaVu: no sideways scroll " + JSON.stringify(deja));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click(".gatelog-main-menu-trigger");
  assert.equal(await page.locator("#gatelogRefreshMenuBtn").isVisible(), true, "REFRESH DATA in the GATELOG menu on phone");
  remoteEditBank(p => { p.appData.areas = ["REMOTE AREA MENU"]; });
  remoteEditTable("gatelog_visits", () => {}); // same rows, new file bytes: a new Git blob to fetch
  calls = await refreshWith("#gatelogRefreshMenuBtn");
  assert.ok(calls.some(c => c.includes("downtime_central_bank")) && calls.some(c => /tables\/gatelog_visits\.json/.test(c)), "GATELOG menu REFRESH DATA reloads central data and GATELOG entries: " + calls.join(" | "));
  assert.match(await page.evaluate(() => document.getElementById("areaPresetAdminList")?.textContent || ""), /REMOTE AREA MENU/);
  assert.match(await page.locator("#gatelogRefreshMenuBtn").textContent(), /REFRESH DATA/);
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Staff management screen (shared with Hub Settings): icon in the heading; reloads users / roles.
  await toHub();
  await page.click("#launchStaffManagementBtn"); await page.locator("#yardHubSettingsRefreshBtn").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(800);
  remoteEditTable("downtime_central_bank", () => {}); remoteEditTable("yard_roles", () => {}); remoteEditTable("yard_hub_tier_config", () => {});
  calls = await refreshWith("#yardHubSettingsRefreshBtn");
  assert.ok(calls.some(c => c.includes("downtime_central_bank")), "Staff management icon reads the central bank");
  assert.ok(calls.some(c => /yard_role|yard_hub_tier/.test(c)), "Staff management icon reloads users / roles: " + calls.join(" | "));

  // STAFF directory workspace: icon in its heading; reloads the central roster.
  await toHub();
  await page.evaluate(() => window.launchStaffWorkspace()); await page.locator("#staffRefreshBtn").waitFor({ state: "visible", timeout: 30000 });
  remoteEditTable("downtime_central_bank", () => {});
  calls = await refreshWith("#staffRefreshBtn");
  assert.ok(calls.some(c => c.includes("downtime_central_bank")), "STAFF icon reads the central bank");

  // Launcher REFRESH DATA kept (one only).
  await toHub();
  assert.equal(await page.locator(".yard-hero button:has-text('REFRESH DATA')").count(), 1, "one launcher REFRESH DATA");
  remoteEditBank(p => { p.appData.areas = ["REMOTE AREA FOUR"]; });
  calls = await refreshWith("#yardHubRefreshBtn");
  assert.match(await page.evaluate(() => document.getElementById("areaPresetAdminList")?.textContent || ""), /REMOTE AREA FOUR/, "launcher REFRESH DATA loaded the remote change");

  // R&M (opens in the page): icon in hero actions reloads R&M from GitHub.
  const rmPage = await openRmInPage(page); await page.waitForTimeout(1500);
  remoteEditTable("repair_maintenance_assets", () => {}); remoteEditTable("yard_roles", () => {});
  calls = await refreshWith("#rmRefreshBtn", rmPage);
  assert.ok(calls.some(c => /repair_maintenance|yard_role|downtime_central/.test(c)), "R&M icon reloads R&M data: " + calls.join(" | "));

  assert.deepEqual(external, [], "External requests: " + external.join(", "));
  assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
  console.log("PASS: YARDHUB UI polish — daily setup removed (data kept), weekly order + export buttons, refresh reloads every module from GitHub");
} finally {
  await browser.close(); server.close();
}
