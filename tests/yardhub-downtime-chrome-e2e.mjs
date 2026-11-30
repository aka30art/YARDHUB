// DOWNTIME chrome (header + main menu) regression test against an in-memory fake GitHub.
// Proves the restyled DOWNTIME header/menu kept every control, id, data-view and handler:
//  - collects the interactive-control inventory of the DOWNTIME shell and compares it with
//    tests/fixtures/downtime-controls-baseline.json (captured from main before the restyle);
//  - counts the event listeners bound to every id'd control (Chrome DevTools protocol);
//  - clicks through the same flows as before (open DOWNTIME, menu, every view, back to menu,
//    settings save, overview, back to WS PILOT) and checks the observable result;
//  - writes desktop and phone screenshots of DOWNTIME, GATELOG, the launcher, Staff and R&M.
// No real GitHub account, token or repository is used and no request may leave for another host.
// Env: DIST (default dist), SHOTS (default ci-screens/downtime-ui), WRITE_BASELINE=1 to (re)write the fixture.
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage, rmFrame, frameView } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve(process.env.DIST || "dist");
const SHOTS = process.env.SHOTS || "ci-screens/downtime-ui";
const BASELINE = path.resolve("tests/fixtures/downtime-controls-baseline.json");
await mkdir(SHOTS, { recursive: true });
const REPO = "YARDHUB-APP-DATA", TOKEN = "chrome-test-token";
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
const external = [], errors = [], unhandled = [];
const bank = () => JSON.parse(gh.readFile(REPO, "database/yardhub-primary/tables/downtime_central_bank.json") || "null")?.rows?.[0]?.payload;

// Every interactive control of the DOWNTIME shell (ids, data-view, data-settings-open, classes of nav items).
const inventory = () => {
  const shell = document.querySelector(".shell");
  const sel = "button,a,input,select,textarea,summary,details,[data-view],[data-settings-open],[id]";
  const controls = [...shell.querySelectorAll(sel)].filter(el => el.id || el.dataset.view || el.dataset.settingsOpen || /^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY|DETAILS)$/.test(el.tagName));
  return {
    ids: [...new Set([...shell.querySelectorAll("[id]")].map(el => el.id))].sort(),
    dataViews: [...shell.querySelectorAll("[data-view]")].map(el => el.tagName.toLowerCase() + "." + el.dataset.view + (el.id ? "#" + el.id : "")).sort(),
    settingsCards: [...shell.querySelectorAll("[data-settings-open]")].map(el => el.dataset.settingsOpen).sort(),
    navItems: [...shell.querySelectorAll(".nav")].map(el => (el.id || el.dataset.view || el.getAttribute("href") || "") + " :: " + el.textContent.replace(/\s+/g, " ").trim()).sort(),
    menuChrome: {
      navMenuIsDetails: !!shell.querySelector("details.nav-menu > summary"),
      navItemsInMenu: [...shell.querySelectorAll("details.nav-menu .nav")].map(el => el.id || el.dataset.view || el.getAttribute("href")).sort(),
      utilitiesInMenu: [...shell.querySelectorAll("details.nav-menu .menu-utilities [id]")].map(el => el.id).sort(),
    },
    controlCount: controls.length,
  };
};

async function listenerCounts(page) {
  const cdp = await page.context().newCDPSession(page);
  const ids = await page.evaluate(() => [...document.querySelectorAll(".shell [id]")].filter(el => /^(BUTTON|A|INPUT|SELECT|TEXTAREA|DETAILS)$/.test(el.tagName)).map(el => el.id));
  const out = {};
  for (const id of ids) {
    const { result } = await cdp.send("Runtime.evaluate", { expression: "document.getElementById(" + JSON.stringify(id) + ")" });
    const { listeners } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId });
    const types = listeners.map(l => l.type).sort();
    if (types.length) out[id] = types.join(",");
  }
  // Generic delegated .nav handlers (onclick property) are bound by class, record them too.
  const navOnclick = await page.evaluate(() => [...document.querySelectorAll(".shell .nav")].map(el => (el.id || el.dataset.view || el.getAttribute("href")) + ":" + (typeof el.onclick === "function")).sort());
  await cdp.detach();
  return { byId: out, navOnclick };
}

const state = () => ({
  activeView: document.querySelector(".view.active")?.id || null,
  activeNav: [...document.querySelectorAll(".shell .nav.active")].map(el => el.dataset.view || el.id).sort(),
  subtitle: document.getElementById("subtitle")?.textContent || "",
  sectionPage: document.body.classList.contains("section-page-open"),
  menuOpen: !!document.querySelector("details.nav-menu")?.open,
  hubVisible: !document.getElementById("yardHub")?.hidden,
  shellShown: getComputedStyle(document.querySelector(".shell")).display !== "none",
  backVisible: (el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== "none")(document.getElementById("returnMainMenu")),
  menuIconVisible: (el => !!el && el.getClientRects().length > 0)(document.querySelector(".shell details.nav-menu > summary")),
  homeIconVisible: (el => !!el && el.getClientRects().length > 0)(document.getElementById("backToYardHub")),
});

const shot = (page, name) => page.screenshot({ path: SHOTS + "/" + name + ".png" });
const behaviour = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => { const h = new URL(r.url()).host; if (!["127.0.0.1:" + server.address().port, "api.github.com", "github-native.invalid"].includes(h) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) external.push(r.url()); });
  await page.route("https://api.github.com/**", async route => {
    const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
    const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
    if (result.status === 404 && /Unhandled/.test(result.body)) unhandled.push(result.body);
    await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
  });
  page.on("dialog", d => d.accept());

  // Connect, create the first DEV owner, sign in.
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
  // Give every DOWNTIME setting one preset so the settings views are not empty.
  await page.waitForTimeout(800);

  const toHub = async () => { await page.goto(base + "/index.html", { waitUntil: "networkidle" }); await signInAgainIfAsked(page); await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(600); };
  const openDowntime = async () => { await page.click("#launchDowntimeBtn"); await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(500); };
  const openMenu = async () => { if (!(await page.evaluate(() => document.querySelector("details.nav-menu").open))) await page.click("details.nav-menu > summary"); await page.waitForTimeout(250); };

  for (const [label, viewport] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]]) {
    await page.setViewportSize(viewport);
    await toHub();
    await shot(page, "launcher-" + label);
    await page.click("#launchGatelogBtn"); await page.waitForTimeout(1500);
    await shot(page, "gatelog-" + label);
    await toHub();
    await page.click("#launchStaffManagementBtn"); await page.waitForTimeout(1500);
    await shot(page, "staff-" + label);
    await toHub();

    await openDowntime();
    behaviour.push([label, "launch", await page.evaluate(state)]);
    await shot(page, "downtime-home-" + label);
    await openMenu();
    behaviour.push([label, "menu-open", await page.evaluate(state)]);
    await shot(page, "downtime-menu-open-" + label);
    // Menu and home stay on every DOWNTIME page; the menu closes after a page is chosen.
    // TODAY (the day screen) is not a section page: no BACK TO DOWNTIME there.
    // WEEKLY Reports and Settings show BACK TO DOWNTIME, which returns to the day screen.
    for (const view of ["weekly", "reports", "settings"]) {
      await openMenu();
      await page.locator('.shell .nav[data-view="' + view + '"]').click();
      await page.waitForTimeout(400);
      const v = await page.evaluate(state);
      behaviour.push([label, "view:" + view, v]);
      assert.equal(v.activeView, view, label + " " + view + ": view opened");
      assert.equal(v.menuOpen, false, label + " " + view + ": menu closes after choosing a page");
      assert.equal(v.menuIconVisible, true, label + " " + view + ": menu icon still visible");
      assert.equal(v.homeIconVisible, true, label + " " + view + ": home icon still visible");
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, "downtime-view-" + view + "-" + label);
      if (view === "weekly") {
        assert.equal(v.sectionPage, false, label + ": the day screen is not a section page");
        assert.equal(v.backVisible, false, label + ": no BACK TO DOWNTIME on the day screen");
        continue;
      }
      assert.equal(v.backVisible, true, label + " " + view + ": BACK TO DOWNTIME visible");
      assert.match(await page.locator("#returnMainMenu").innerText(), /BACK TO DOWNTIME/);
      await page.click("#returnMainMenu");
      await page.waitForTimeout(300);
      const back = await page.evaluate(state);
      behaviour.push([label, "returnMainMenu after " + view, back]);
      assert.equal(back.activeView, "weekly", label + ": BACK TO DOWNTIME after " + view + " goes to the day screen");
      assert.deepEqual(back.activeNav, ["weekly"]);
      assert.equal(back.subtitle, "Weekly recording sheet · Monday–Saturday");
      assert.equal(back.sectionPage, false);
      assert.equal(back.menuOpen, false);
      assert.equal(back.backVisible, false);
    }
    await shot(page, "downtime-return-main-menu-" + label);
    // Settings card opens and back to the hub works.
    await openMenu();
    await page.locator('.shell .nav[data-view="settings"]').click();
    await page.locator('[data-settings-open="areas"]').click();
    await page.locator("#newAreaPreset").waitFor({ state: "visible" });
    const areas = await page.evaluate(state);
    behaviour.push([label, "settings:areas", areas]);
    assert.equal(areas.backVisible, false, label + ": settings sub-page hides BACK TO DOWNTIME");
    assert.equal(await page.locator("#settingsPanelAreas [data-settings-back]").isVisible(), true, label + ": BACK TO SETTINGS visible");
    await shot(page, "downtime-settings-areas-" + label);
    if (label === "desktop") {
      await page.fill("#newAreaPreset", "CHROME AREA"); await page.click("#addAreaPresetBtn");
      await page.waitForFunction(() => /Added area CHROME AREA/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 });
      assert.deepEqual(bank().appData.areas, ["CHROME AREA"], "area save still committed to GitHub");
    }
    // Back to Settings (hub), then BACK TO DOWNTIME (day screen), then Overview.
    await page.click("#settingsPanelAreas [data-settings-back]");
    await page.locator("#settingsHub").waitFor({ state: "visible" });
    assert.equal(await page.locator("#returnMainMenu").isVisible(), true, label + ": BACK TO DOWNTIME back on the settings hub");
    await page.click("#returnMainMenu");
    await page.waitForTimeout(300);
    assert.equal((await page.evaluate(state)).activeView, "weekly", label + ": BACK TO DOWNTIME from the settings hub goes to the day screen");
    // Overview opens from the menu and closes with Escape.
    await openMenu();
    await page.locator(".shell .overview-link").click();
    await page.waitForTimeout(400);
    const overviewOpen = await page.evaluate(() => !document.getElementById("overviewOverlay").hidden);
    behaviour.push([label, "overview", { overviewOpen }]);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    // Back to WS PILOT.
    await openMenu();
    await page.click("#backToYardHub");
    await page.waitForTimeout(300);
    const s = await page.evaluate(state);
    behaviour.push([label, "backToYardHub", { hubVisible: s.hubVisible, shellShown: s.shellShown }]);
    assert.equal(s.hubVisible, true, "BACK TO WS PILOT shows the launcher");
    assert.equal(s.shellShown, false, "BACK TO WS PILOT hides DOWNTIME");
    // Phone layout must not overflow sideways.
    if (label === "phone") {
      await openDowntime();
      const lay = await page.evaluate(() => ({ vw: innerWidth, sw: document.documentElement.scrollWidth }));
      assert.ok(lay.sw <= lay.vw + 1, "DOWNTIME phone overflow " + JSON.stringify(lay));
      await openMenu();
      const lay2 = await page.evaluate(() => ({ vw: innerWidth, sw: document.documentElement.scrollWidth }));
      assert.ok(lay2.sw <= lay2.vw + 1, "DOWNTIME phone menu overflow " + JSON.stringify(lay2));
    }
  }
  // R&M (separate page) for the unchanged-module comparison.
  await page.setViewportSize({ width: 1440, height: 1000 });
  await toHub();
  await openRmInPage(page); // R&M opens in the page, no navigation
  await page.waitForTimeout(2000);
  await shot(page, "repair-maintenance-desktop");

  // The legacy Staff workspace reuses the DOWNTIME .shell; it must look exactly as before.
  for (const [label, viewport] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]]) {
    await page.setViewportSize(viewport);
    await toHub();
    const launched = await page.evaluate(() => { if (typeof window.launchStaffWorkspace !== "function") return false; window.launchStaffWorkspace(); return document.querySelector(".shell")?.style.display !== "none"; });
    assert.equal(launched, true, "legacy Staff workspace opens");
    await page.waitForTimeout(800);
    await shot(page, "staff-workspace-" + label);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Inventory + listeners on a fresh DOWNTIME launch.
  await toHub(); await openDowntime();
  const inv = await page.evaluate(inventory);
  // REFRESH DATA and LOG OUT moved into the menu's ADMIN group: same ids, still inside the DOWNTIME main menu.
  const admin = await page.evaluate(() => ({ heading: document.querySelector("details.nav-menu #menuAdminHeading")?.textContent.trim(), refresh: !!document.querySelector("details.nav-menu #manualRefreshBtn"), logout: !!document.querySelector("details.nav-menu #logoutBtn") }));
  assert.deepEqual(admin, { heading: "ADMIN", refresh: true, logout: true }, "ADMIN group in the menu " + JSON.stringify(admin));
  const listeners = await listenerCounts(page);
  const current = { inventory: inv, listeners, behaviour };
  await writeFile(SHOTS + "/downtime-controls.json", JSON.stringify(current, null, 2));
  if (process.env.WRITE_BASELINE) {
    await mkdir(path.dirname(BASELINE), { recursive: true });
    await writeFile(BASELINE, JSON.stringify(current, null, 2) + "\n");
    console.log("Baseline written to " + BASELINE);
  } else {
    const baseline = JSON.parse(await readFile(BASELINE, "utf8"));
    // Undo Last Action was removed on the owner's request (its unused JS stays guarded).
    const removedOnRequest = new Set(["undoBtn"]);
    const missing = baseline.inventory.ids.filter(id => !inv.ids.includes(id) && !removedOnRequest.has(id));
    for (const id of removedOnRequest) assert.equal(inv.ids.includes(id), false, "#" + id + " removed on request");
    assert.deepEqual(missing, [], "DOWNTIME ids removed: " + missing.join(", "));
    assert.deepEqual(inv.dataViews, baseline.inventory.dataViews, "data-view controls changed");
    assert.deepEqual(inv.settingsCards, baseline.inventory.settingsCards, "settings cards changed");
    assert.deepEqual(inv.navItems.map(s => s.split(" :: ")[0]), baseline.inventory.navItems.map(s => s.split(" :: ")[0]), "menu items changed");
    assert.deepEqual(inv.menuChrome, baseline.inventory.menuChrome, "menu contents moved out of the DOWNTIME main menu");
    // PLANT ON/OFF is disabled and hidden on request: its markup stays (ids above) but it has no click
    // handler and stays hidden/disabled even for DEV, who holds canControlPlantPower.
    const disabledOnRequest = new Set(["plantOperatorToggle"]);
    for (const [id, types] of Object.entries(baseline.listeners.byId)) {
      if (removedOnRequest.has(id)) { assert.equal(listeners.byId[id], undefined, "#" + id + " removed"); continue; }
      if (disabledOnRequest.has(id)) { assert.equal(listeners.byId[id], undefined, "#" + id + " must have no click handler"); continue; }
      assert.equal(listeners.byId[id], types, "listeners on #" + id);
    }
    assert.equal(await page.locator("#plantOperatorToggle").isVisible(), false, "PLANT ON/OFF hidden");
    assert.equal(await page.locator("#plantOperatorToggle").isDisabled(), true, "PLANT ON/OFF disabled");
    assert.deepEqual(listeners.navOnclick, baseline.listeners.navOnclick, ".nav onclick handlers");
    assert.deepEqual(behaviour, baseline.behaviour, "DOWNTIME navigation behaviour changed");
    // The DOWNTIME header follows the GATELOG / R&M hero: icon main menu and home button in the hero.
    const hero = await page.evaluate(() => {
      const side = document.querySelector(".shell > .side.downtime-hero"), summary = side?.querySelector("details.nav-menu > summary"), home = document.getElementById("backToYardHub");
      const r = el => el?.getBoundingClientRect();
      return { side: !!side, title: side?.querySelector(".downtime-hero-title h1")?.textContent, summaryW: r(summary)?.width, homeW: r(home)?.width, sideTop: r(side)?.top, homeInside: side?.contains(home) };
    });
    assert.equal(hero.side, true, "DOWNTIME hero header present");
    assert.equal(hero.title, "/DOWNTIME");
    assert.ok(hero.summaryW <= 60 && hero.homeW <= 60, "menu and home are hero icon buttons " + JSON.stringify(hero));
    assert.equal(hero.homeInside, true);
    const added = inv.ids.filter(id => !baseline.inventory.ids.includes(id));
    console.log("New presentational ids: " + (added.join(", ") || "none"));
  }
  assert.deepEqual(external, [], "External requests: " + external.join(", "));
  assert.deepEqual(unhandled, [], "Unhandled GitHub API calls: " + unhandled.join(" | "));
  assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
  console.log("PASS: DOWNTIME chrome — every control, data-view, listener and navigation result matches main; screenshots in " + SHOTS);
} finally {
  await browser.close(); server.close();
}
