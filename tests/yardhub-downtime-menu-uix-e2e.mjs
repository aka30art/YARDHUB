// DOWNTIME menu / navigation UIX against an in-memory fake GitHub (no real token, repository or live data).
//  - BACK TO DOWNTIME goes back to the day screen; it only shows on WEEKLY Reports and the Settings hub.
//  - The header keeps refresh, menu and home on every DOWNTIME page, with the words REFRESH / MENU / HOME.
//  - Menu order: TODAY, WEEKLY Reports, Overview, then ADMIN: Settings, Central Data Bank Admin, REFRESH DATA, LOG OUT.
//  - Settings sub-pages only offer ‹ BACK TO SETTINGS.
//  - DAILY CHECKLIST and CREW are labelled buttons beside ADD DOWNTIME ENTRY; CREW only with canManageStaff.
// Env: DIST (default dist), SHOTS (default ci-screens/downtime-menu-uix).
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage, rmFrame } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve(process.env.DIST || "dist");
const SHOTS = process.env.SHOTS || "ci-screens/downtime-menu-uix";
await mkdir(SHOTS, { recursive: true });
const REPO = "WSPILOT-MENU-UIX-DATA", TOKEN = "fake-menu-uix-token-for-local-tests-only-0001";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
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
const errors = [];
const VIEWPORTS = [["phone", { width: 390, height: 844 }], ["desktop", { width: 1440, height: 1000 }]];
const MENU_ORDER = ["TODAY", "WEEKLY Reports", "Overview", "ADMIN", "Settings", "Central Data Bank Admin", "REFRESH DATA", "LOG OUT"];
const UTILITY_IDS = ["menuAccount", "cloudStatus", "lastSync", "subtitle", "manualRefreshBtn", "onDuty", "logoutBtn", "centralAdminNav"];

// Everything the checks need from the page in one read.
const facts = () => {
  const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden";
  const r = el => el.getBoundingClientRect();
  const side = document.querySelector(".shell > .side.downtime-hero");
  const refresh = document.getElementById("downtimeRefreshBtn"), summary = document.querySelector(".shell details.nav-menu > summary"), home = document.getElementById("backToYardHub");
  const word = el => { const w = el?.querySelector(".downtime-hero-word"); return w && vis(w) && r(w).top >= r(el).bottom - 1 ? w.textContent.trim() : null; };
  const back = document.getElementById("returnMainMenu");
  return {
    activeView: document.querySelector(".view.active")?.id || null,
    activeNav: [...document.querySelectorAll(".shell .nav.active")].map(el => el.dataset.view || el.id),
    subtitle: document.getElementById("subtitle")?.textContent || "",
    sectionPage: document.body.classList.contains("section-page-open"),
    menuOpen: !!document.querySelector(".shell details.nav-menu")?.open,
    refreshVisible: vis(refresh), menuVisible: vis(summary), homeVisible: vis(home),
    words: [word(refresh), word(summary), word(home)],
    boxes: [refresh, summary, home].map(el => Math.round(r(el).width) + "x" + Math.round(r(el).height)),
    svgs: [refresh, summary, home].map(el => Math.round(r(el.querySelector("svg")).width)),
    order: r(refresh).right <= r(summary).left && r(summary).right <= r(home).left,
    backVisible: vis(back), backText: (back?.innerText || "").replace(/\s+/g, " ").trim(), backLabel: back?.getAttribute("aria-label"),
    brand: side?.querySelector(".downtime-brand-name")?.textContent.trim(),
    brandSup: !!side?.querySelector(".downtime-brand-name sup"),
    hero: (side?.querySelector(".downtime-hero-title")?.textContent || "").replace(/\s+/g, " ").trim(),
    bodyText: document.body.innerText,
    scrollX: document.documentElement.scrollWidth > innerWidth + 1,
  };
};

try {
  for (const [label, viewport] of VIEWPORTS) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: label === "phone" ? 2 : 1 });
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(label + ": " + e.message));
    await page.route("https://api.github.com/**", async route => {
      const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
      const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
      await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
    });
    page.on("dialog", d => d.dismiss());
    const shoot = async name => { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(250); await page.screenshot({ path: path.join(SHOTS, name + "-" + label + ".png") }); };
    const f = () => page.evaluate(facts);
    const openMenu = async () => { if (!(await page.evaluate(() => document.querySelector(".shell details.nav-menu").open))) await page.click(".shell details.nav-menu > summary"); await page.waitForTimeout(250); };
    const choose = async view => { await openMenu(); await page.locator('.shell .nav[data-view="' + view + '"]').click(); await page.waitForTimeout(350); };
    const signIn = async (user, pin) => {
      await page.selectOption("#centralUsername", user);
      for (const digit of pin) await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
      await page.click("#unlockBtn");
      await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
      await page.waitForTimeout(600);
    };

    await page.goto(base + "/index.html", { waitUntil: "networkidle" });
    await page.locator("#yardhub-github-connect-overlay").waitFor({ state: "visible", timeout: 30000 });
    await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
    await page.click('#yardhub-github-connect-form button[type="submit"]');
    await page.locator("#authGate .authbox").waitFor({ state: "visible", timeout: 30000 });
    if (await page.locator("#firstDevBootstrapPanel").isVisible().catch(() => false)) {
      await page.click("#firstDevBootstrapPanel summary");
      await page.fill("#devBootstrapPin", "2468"); await page.fill("#devBootstrapPinConfirm", "2468");
      await page.click("#initialiseDevBtn");
      await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
    }
    await signIn("DEV", "2468");

    // 1. Launch DOWNTIME: day screen, header words, no back button.
    await page.click("#launchDowntimeBtn");
    await page.locator(".shell details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 });
    await page.waitForTimeout(700);
    let s = await f();
    assert.equal(s.activeView, "weekly", label + ": DOWNTIME opens on the day screen");
    assert.deepEqual([s.refreshVisible, s.menuVisible, s.homeVisible], [true, true, true], label + ": refresh, menu, home visible");
    assert.deepEqual(s.words, ["REFRESH", "MENU", "HOME"], label + ": words under the header icons " + JSON.stringify(s.words));
    const box = label === "phone" ? "40x40" : "46x46";
    assert.deepEqual(s.boxes, [box, box, box], label + ": icon boxes keep their size " + JSON.stringify(s.boxes));
    assert.ok(s.svgs.every(w => w >= 22), label + ": icons not shrunk " + JSON.stringify(s.svgs));
    assert.equal(s.order, true, label + ": refresh, menu, home order");
    assert.equal(s.backVisible, false, label + ": no BACK TO DOWNTIME on the day screen");
    assert.equal(s.brand, "WS PILOT"); assert.equal(s.brandSup, false);
    assert.match(s.hero, /\/\s*DOWN\s*TIME/); assert.match(s.hero, /PLANT DOWNTIME TRACKER/);
    assert.doesNotMatch(s.bodyText, /DOWNTIME\s*®|YARD\s*HUB|YARDHUB/i, label + ": no old product name");
    assert.equal(s.scrollX, false, label + ": no sideways scroll");
    await shoot("1-day-screen");

    // 2. DAILY CHECKLIST and CREW: labelled, >=44px, inside the DAY TO DAY section; no Undo button;
    //    ADD DOWNTIME ENTRY spans the full width of the Downtime entries box, solid yellow.
    assert.equal(await page.evaluate(() => document.querySelector("details.day-setup").open), false, label + ": DAY TO DAY starts closed");
    await page.click(".day-setup > summary .day-setup-label");
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.querySelector("details.day-setup").open), true, label + ": DAY TO DAY opens");
    const tools = await page.evaluate(() => {
      const r = el => el.getBoundingClientRect(), vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== "none";
      const d = document.getElementById("openDailyTasks"), c = document.getElementById("crewSwitchboardBtn"), add = document.getElementById("addEntry");
      const panel = document.querySelector(".downtime-entry-panel"), list = document.getElementById("entries") || panel;
      const pr = r(panel), cs = getComputedStyle(panel), inner = { left: pr.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth), right: pr.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth) };
      return { dText: d.innerText.replace(/\s+/g, " ").trim(), cText: c.innerText.replace(/\s+/g, " ").trim(), dVis: vis(d), cVis: vis(c),
        dSize: [Math.round(r(d).width), Math.round(r(d).height)], cSize: [Math.round(r(c).width), Math.round(r(c).height)],
        inDayToDay: !!d.closest("details.day-setup .day-setup-body") && !!c.closest("details.day-setup .day-setup-body"),
        notInEntryBox: !panel.contains(d) && !panel.contains(c),
        svgs: !!d.querySelector("svg") && !!c.querySelector("svg"), undoGone: !document.getElementById("undoBtn") && !/UNDO/i.test(panel.innerText), aria: [d.getAttribute("aria-label"), c.getAttribute("aria-label")],
        add: { left: Math.round(r(add).left - inner.left), right: Math.round(inner.right - r(add).right), h: Math.round(r(add).height), bg: getComputedStyle(add).backgroundColor, text: add.innerText.trim() } };
    });
    assert.equal(tools.dText, "DAILY CHECKLIST"); assert.equal(tools.cText, "CREW");
    assert.equal(tools.dVis && tools.cVis, true, label + ": both visible for DEV (canManageStaff)");
    assert.ok(tools.dSize.every(v => v >= 44) && tools.cSize.every(v => v >= 44), label + ": tap size >= 44px " + JSON.stringify(tools));
    assert.equal(tools.inDayToDay && tools.notInEntryBox && tools.svgs, true, label + ": DAILY CHECKLIST and CREW inside DAY TO DAY " + JSON.stringify(tools));
    assert.equal(tools.undoGone, true, label + ": Undo Last Action removed");
    assert.ok(Math.abs(tools.add.left) <= 1 && Math.abs(tools.add.right) <= 1 && tools.add.h >= 44, label + ": ADD DOWNTIME ENTRY spans the entries box " + JSON.stringify(tools.add));
    assert.equal(tools.add.bg, "rgb(255, 196, 0)", label + ": ADD DOWNTIME ENTRY solid yellow");
    assert.deepEqual(tools.aria, ["Open Daily Tasks", "Open Crew Switchboard"]);
    // Day tabs and OPERATOR ON DUTY still work.
    assert.equal(await page.locator("#dayTabs > *").count(), 6, label + ": six day tabs");
    await page.locator("#dayTabs > *").nth(1).click(); await page.waitForTimeout(200);
    assert.equal((await page.locator("#dayHeading").textContent()).trim(), "TUESDAY", label + ": day tab switches the day");
    await page.locator("#dayTabs > *").first().click(); await page.waitForTimeout(200);
    assert.equal(await page.locator("#openDailyOperator").isVisible(), true, label + ": OPERATOR ON DUTY kept");
    // Checklist pop-up with SAVE & LOCK FOR TODAY.
    await page.click("#openDailyTasks");
    await page.locator("#dailyTasksModal.show .daily-tasks-modal").waitFor({ state: "visible", timeout: 10000 });
    assert.match(await page.locator("#dailyTasksModal").innerText(), /SAVE & LOCK FOR TODAY/, label + ": SAVE & LOCK FOR TODAY in the checklist");
    await page.screenshot({ path: path.join(SHOTS, "2-daily-checklist-" + label + ".png") });
    await page.click("#closeDailyTasks"); await page.waitForTimeout(200);
    // Crew switchboard pop-up.
    await page.click("#crewSwitchboardBtn");
    await page.locator("#crewSwitchboardBackdrop:not([hidden]) .crew-switchboard-modal").waitFor({ state: "visible", timeout: 10000 });
    await page.screenshot({ path: path.join(SHOTS, "3-crew-switchboard-" + label + ".png") });
    await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    await page.evaluate(() => { const m = document.getElementById("crewSwitchboardBackdrop"); if (m && !m.hidden) document.querySelector("#crewSwitchboardBackdrop [data-crew-close], #crewSwitchboardBackdrop .crew-switchboard-close")?.click(); });
    await page.evaluate(() => { const m = document.getElementById("crewSwitchboardBackdrop"); if (m) m.hidden = true; });
    await page.evaluate(() => { document.querySelector("details.day-setup").open = false; });

    // 3. Menu order and every utility still in the menu.
    await openMenu();
    const menu = await page.evaluate(() => {
      const panel = document.querySelector(".shell details.nav-menu .downtime-menu-panel");
      const items = [...panel.querySelectorAll(".nav-items > .nav, .nav-items > .menu-action, .nav-items > .menu-group-heading")];
      return { order: items.map(el => el.textContent.replace(/[▦▤⚙▣↻↪]/g, "").replace(/\s+/g, " ").trim()),
        ids: [...panel.querySelectorAll("[id]")].map(el => el.id), adminHidden: getComputedStyle(document.getElementById("centralAdminNav")).display === "none", adminTarget: document.getElementById("centralAdminNav").target };
    });
    assert.deepEqual(menu.order, MENU_ORDER, label + ": menu order " + JSON.stringify(menu.order));
    for (const id of UTILITY_IDS) assert.ok(menu.ids.includes(id), label + ": #" + id + " still in the menu");
    assert.equal(menu.adminTarget, "_blank", label + ": Central Data Bank Admin still opens a new tab");
    s = await f();
    assert.deepEqual(s.words, ["REFRESH", "MENU", "HOME"], label + ": words stay visible with the menu open");
    await shoot("4-menu-open");

    // 4. TODAY: stays on the day screen, menu closes, no back button.
    await page.locator('.shell .nav[data-view="weekly"]').click(); await page.waitForTimeout(350);
    s = await f();
    assert.deepEqual({ v: s.activeView, nav: s.activeNav, sec: s.sectionPage, open: s.menuOpen, back: s.backVisible, menu: s.menuVisible, home: s.homeVisible },
      { v: "weekly", nav: ["weekly"], sec: false, open: false, back: false, menu: true, home: true }, label + ": TODAY " + JSON.stringify(s.activeNav));

    // 5. WEEKLY Reports, then BACK TO DOWNTIME.
    await choose("reports");
    s = await f();
    assert.deepEqual({ v: s.activeView, open: s.menuOpen, back: s.backVisible, menu: s.menuVisible, home: s.homeVisible, refresh: s.refreshVisible, words: s.words },
      { v: "reports", open: false, back: true, menu: true, home: true, refresh: true, words: ["REFRESH", "MENU", "HOME"] }, label + ": WEEKLY Reports header");
    assert.match(s.backText, /^← BACK TO DOWNTIME$/); assert.equal(s.backLabel, "Back to the DOWNTIME day screen");
    await shoot("5-weekly-reports");
    await page.click("#returnMainMenu"); await page.waitForTimeout(350);
    s = await f();
    assert.deepEqual({ v: s.activeView, sub: s.subtitle, sec: s.sectionPage, open: s.menuOpen, back: s.backVisible },
      { v: "weekly", sub: "Weekly recording sheet · Monday–Saturday", sec: false, open: false, back: false }, label + ": BACK TO DOWNTIME from reports");

    // 6. Settings hub, Area Presets sub-page, BACK TO SETTINGS, BACK TO DOWNTIME.
    await choose("settings");
    s = await f();
    assert.deepEqual({ v: s.activeView, open: s.menuOpen, back: s.backVisible, menu: s.menuVisible, home: s.homeVisible },
      { v: "settings", open: false, back: true, menu: true, home: true }, label + ": Settings hub header");
    await shoot("6-settings-hub");
    await page.click('[data-settings-open="areas"]');
    await page.locator("#settingsPanelAreas").waitFor({ state: "visible" });
    s = await f();
    assert.equal(s.backVisible, false, label + ": no BACK TO DOWNTIME on a settings sub-page");
    assert.equal(await page.locator("#settingsPanelAreas [data-settings-back]").isVisible(), true, label + ": BACK TO SETTINGS visible");
    assert.equal(s.menuVisible && s.homeVisible, true, label + ": menu and home on the settings sub-page");
    await shoot("7-settings-area-presets");
    await page.click("#settingsPanelAreas [data-settings-back]");
    await page.locator("#settingsHub").waitFor({ state: "visible" });
    assert.equal((await f()).backVisible, true, label + ": BACK TO DOWNTIME back on the settings hub");
    await page.click("#returnMainMenu"); await page.waitForTimeout(350);
    s = await f();
    assert.deepEqual({ v: s.activeView, back: s.backVisible, open: s.menuOpen }, { v: "weekly", back: false, open: false }, label + ": settings hub → day screen");
    // BACK TO DOWNTIME straight from a settings sub-page path: open a sub-page, then TODAY, then Settings shows the hub again.
    await choose("settings"); await page.click('[data-settings-open="reasons"]'); await page.waitForTimeout(200);
    await choose("weekly");
    assert.equal((await f()).backVisible, false);
    await choose("reports");
    assert.equal((await f()).backVisible, true, label + ": back button returns on reports after a settings sub-page");
    await page.click("#returnMainMenu"); await page.waitForTimeout(300);

    // 7. Overview opens its overlay and the menu closes.
    await openMenu();
    await page.locator(".shell .overview-link").click(); await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => !document.getElementById("overviewOverlay").hidden), true, label + ": Overview opens");
    assert.equal((await f()).menuOpen, false, label + ": menu closes after Overview");
    await page.keyboard.press("Escape"); await page.waitForTimeout(200);
    await page.evaluate(() => { const o = document.getElementById("overviewOverlay"); if (o && !o.hidden) { o.hidden = true; o.setAttribute("aria-hidden", "true"); } });

    // 8. Hero refresh and menu REFRESH DATA both still work.
    for (const sel of ["#downtimeRefreshBtn", "#manualRefreshBtn"]) {
      if (sel === "#manualRefreshBtn") await openMenu();
      await page.evaluate(() => { window.__menuUixRefresh = 0; window.addEventListener("yardhub:manual-refresh", e => { if (!e.detail?.auto) window.__menuUixRefresh++; }, { once: true }); });
      await page.click(sel);
      await page.waitForFunction(() => window.__menuUixRefresh >= 1, null, { timeout: 30000 });
    }

    // 9. Home from a section page lands on the hub; DOWNTIME then opens on the day screen without a back button.
    await choose("reports");
    await page.click("#backToYardHub");
    await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
    await page.click("#launchDowntimeBtn");
    await page.locator(".shell details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 });
    await page.waitForTimeout(500);
    s = await f();
    assert.deepEqual({ v: s.activeView, back: s.backVisible, sec: s.sectionPage }, { v: "weekly", back: false, sec: false }, label + ": reopening DOWNTIME lands on the day screen");

    // 10. Without canManageStaff, CREW is hidden (desktop only: create a Main Operator USER and sign in as them).
    if (label === "desktop") {
      await page.click("#backToYardHub");
      await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
      await page.locator("#launchStaffManagementBtn").click();
      await page.locator("#yardHubSettingsUsers").waitFor({ state: "visible", timeout: 30000 });
      await page.click("#yardHubSettingsUsers");
      await page.locator("#yardHubUserAdd").waitFor({ state: "visible", timeout: 30000 });
      await page.click("#yardHubUserAdd");
      await page.locator("#yardHubUserModal").waitFor({ state: "visible" });
      await page.fill("#yardHubUserUsername", "opuix");
      await page.fill("#yardHubUserDisplay", "Op Uix");
      const roleValue = await page.evaluate(() => [...document.querySelectorAll("#yardHubUserYardRole option")].find(o => o.textContent.trim() === "Main Operator")?.value);
      await page.selectOption("#yardHubUserYardRole", roleValue);
      await page.fill("#yardHubUserPin", "1357");
      await page.click("#yardHubUserSave");
      await page.waitForFunction(() => !document.getElementById("yardHubUserSave")?.disabled, null, { timeout: 30000 });
      await page.waitForTimeout(500);
      if (!(await page.locator("#yardHubUserModal").isHidden())) await page.click("#yardHubUserCancel");
      // LOG OUT from the DOWNTIME menu (ADMIN group) still works.
      await page.goto(base + "/index.html", { waitUntil: "networkidle" });
      await signInAgainIfAsked(page);
      await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
      await page.click("#launchDowntimeBtn");
      await page.locator(".shell details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 });
      await openMenu();
      await page.click("#logoutBtn");
      await page.locator("#authGate .authbox").waitFor({ state: "visible", timeout: 30000 });
      await page.waitForFunction(() => [...document.querySelectorAll("#centralUsername option")].some(o => /opuix/i.test(o.value + o.textContent)), null, { timeout: 30000 });
      const opValue = await page.evaluate(() => [...document.querySelectorAll("#centralUsername option")].find(o => /opuix/i.test(o.value + o.textContent)).value);
      await signIn(opValue, "1357");
      const canOpen = await page.evaluate(() => document.getElementById("launchDowntimeBtn")?.disabled === false);
      assert.equal(canOpen, true, "Main Operator can open DOWNTIME");
      await page.click("#launchDowntimeBtn");
      await page.locator(".shell details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 });
      await page.waitForTimeout(700);
      await page.evaluate(() => { document.querySelector("details.day-setup").open = true; });
      const op = await page.evaluate(() => { const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== "none"; return { crew: vis(document.getElementById("crewSwitchboardBtn")), daily: vis(document.getElementById("openDailyTasks")), dailyH: Math.round(document.getElementById("openDailyTasks").getBoundingClientRect().height) }; });
      assert.deepEqual(op, { crew: false, daily: true, dailyH: op.dailyH }, "CREW hidden without canManageStaff " + JSON.stringify(op));
      assert.ok(op.dailyH >= 44, "DAILY CHECKLIST still >= 44px alone");
      await shoot("8-day-screen-without-crew");
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
console.log("PASS: DOWNTIME menu UIX — back goes to the day screen, menu and home stay, labelled checklist/crew and header icons, ADMIN group. Screenshots in " + SHOTS);
