// Regression test: module headers must not paint on top of pop-up windows.
// Reproduces the DOWNTIME daily-checklist pop-up being covered by the hero header,
// and audits the same class of bug across every module.
// Uses an in-memory fake GitHub. No real token, repository or live data.
//
// Env: DIST (default dist), SHOTS (default ci-screens/header-overlays),
//      RECORD_ONLY=1 to take screenshots and report coverage without failing
//      (used to capture "before" shots of the known bug).
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage, rmFrame, frameView } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve(process.env.DIST || "dist");
const SHOTS = process.env.SHOTS || "ci-screens/header-overlays";
const RECORD_ONLY = process.env.RECORD_ONLY === "1";
await mkdir(SHOTS, { recursive: true });
const REPO = "YARDHUB-APP-DATA", TOKEN = "overlay-test-token";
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
const external = [], errors = [], unhandled = [];
const findings = [];

const VIEWPORTS = [
  ["desktop", { width: 1440, height: 1000 }],
  ["laptop", { width: 1280, height: 800 }],
  ["phone", { width: 390, height: 844 }],
];

// Ground-truth paint check: sample the top edge and corners of the dialog.
// A header may sit underneath a modal (correct). It must not be the topmost
// painted element at any point that belongs to the dialog box.
const measureCoverage = ({ dialogSelector, headerSelectors }) => {
  const dialog = document.querySelector(dialogSelector);
  if (!dialog) return { found: false, covered: false, reason: "dialog not found: " + dialogSelector };
  const style = getComputedStyle(dialog);
  if (style.display === "none" || style.visibility === "hidden" || dialog.hidden) {
    return { found: false, covered: false, reason: "dialog not visible: " + dialogSelector };
  }
  const dr = dialog.getBoundingClientRect();
  if (dr.width < 2 || dr.height < 2) return { found: false, covered: false, reason: "dialog has no box" };
  const headerNodes = (headerSelectors || [
    ".side.downtime-hero",
    ".gatelog-hero",
    "header.hero",
    ".hero",
    ".yard-hero",
    ".yard-hub-settings-heading",
  ]).map(s => [...document.querySelectorAll(s)]).flat().filter(el => {
    if (!el) return false;
    const r = el.getBoundingClientRect(), st = getComputedStyle(el);
    return st.display !== "none" && st.visibility !== "hidden" && r.width > 1 && r.height > 1;
  });
  const hitsHeader = el => headerNodes.some(h => h === el || h.contains(el));
  const hitsDialog = el => el === dialog || dialog.contains(el);
  const backdrop = dialog.closest(".modalback, .gatelog-modal, .staff-modal-backdrop, .crew-switchboard-backdrop, .yard-hub-user-modal, .overlay, .overview-overlay, #yardhub-github-connect-overlay, #authGate") || dialog;
  const hitsBackdrop = el => el === backdrop || backdrop.contains(el);
  const clamp = (x, y) => [Math.max(0, Math.min(innerWidth - 1, x)), Math.max(0, Math.min(innerHeight - 1, y))];
  const covers = [];
  const points = [
    [dr.left + Math.min(24, dr.width / 2), dr.top + 6],
    [dr.left + dr.width / 2, dr.top + 6],
    [dr.right - Math.min(24, dr.width / 2), dr.top + 6],
    [dr.left + dr.width / 2, dr.top + Math.min(28, dr.height / 3)],
    [dr.left + 12, dr.top + 12],
    [dr.right - 12, dr.top + 12],
  ].map(([x, y]) => clamp(x, y));
  for (const [x, y] of points) {
    const stack = document.elementsFromPoint(x, y);
    const firstHeader = stack.find(hitsHeader);
    const firstDialog = stack.find(hitsDialog);
    if (firstHeader && (!firstDialog || stack.indexOf(firstHeader) < stack.indexOf(firstDialog))) {
      covers.push({ kind: "header-above-dialog", x: Math.round(x), y: Math.round(y), top: (firstHeader.id && "#" + firstHeader.id) || String(firstHeader.className || firstHeader.tagName) });
    }
  }
  // The dimming backdrop must also sit above the header. Otherwise the header stays
  // undimmed and will cover the dialog as soon as the window is short enough.
  for (const header of headerNodes) {
    const hr = header.getBoundingClientRect();
    const samples = [
      [hr.left + Math.min(40, hr.width / 4), hr.top + Math.min(16, hr.height / 3)],
      [hr.left + hr.width / 2, hr.top + Math.min(16, hr.height / 3)],
      [hr.right - Math.min(40, hr.width / 4), hr.top + Math.min(16, hr.height / 3)],
    ].map(([x, y]) => clamp(x, y));
    for (const [x, y] of samples) {
      if (x >= dr.left && x <= dr.right && y >= dr.top && y <= dr.bottom) continue;
      const stack = document.elementsFromPoint(x, y);
      const firstHeader = stack.find(hitsHeader);
      const firstBackdrop = stack.find(hitsBackdrop);
      if (firstHeader && firstBackdrop && stack.indexOf(firstHeader) < stack.indexOf(firstBackdrop)) {
        covers.push({ kind: "header-above-backdrop", x: Math.round(x), y: Math.round(y), top: (firstHeader.id && "#" + firstHeader.id) || String(firstHeader.className || firstHeader.tagName) });
      }
    }
  }
  return {
    found: true,
    covered: covers.length > 0,
    covers,
    dialog: { top: Math.round(dr.top), bottom: Math.round(dr.bottom), left: Math.round(dr.left), right: Math.round(dr.right), w: Math.round(dr.width), h: Math.round(dr.height) },
    headers: headerNodes.map(el => {
      const r = el.getBoundingClientRect(), st = getComputedStyle(el);
      return { sel: String(el.className).slice(0, 80), z: st.zIndex, pos: st.position, top: Math.round(r.top), bottom: Math.round(r.bottom) };
    }),
  };
};

const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage: false });

async function record(page, id, viewport, dialogSelector, extraHeaders) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  const result = await page.evaluate(measureCoverage, { dialogSelector, headerSelectors: extraHeaders });
  const row = { id, viewport, ...result };
  findings.push(row);
  await shot(page, `${id}-${viewport}`);
  return row;
}

async function closeUi(page) {
  await page.keyboard.press("Escape").catch(() => {});
  await page.evaluate(() => {
    document.querySelectorAll(".modalback.show").forEach(el => {
      el.classList.remove("show");
      el.setAttribute("aria-hidden", "true");
    });
    const g = document.getElementById("gatelogModal");
    if (g) { g.hidden = true; document.body.classList.remove("gatelog-modal-open"); }
    document.querySelectorAll(".overlay.open, .overlay[style*='display: grid'], .overlay[style*='display:grid']").forEach(el => {
      el.classList.remove("open");
      el.style.display = "none";
    });
    document.querySelectorAll(".staff-modal-backdrop, .crew-switchboard-backdrop, .yard-hub-user-modal").forEach(el => { el.hidden = true; });
    const ov = document.getElementById("overviewOverlay");
    if (ov) { ov.hidden = true; ov.setAttribute("aria-hidden", "true"); }
  });
  await page.waitForTimeout(150);
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => {
    const h = new URL(r.url()).host;
    if (!["127.0.0.1:" + server.address().port, "api.github.com", "github-native.invalid"].includes(h) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) external.push(r.url());
  });
  await page.route("https://api.github.com/**", async route => {
    const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
    const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
    if (result.status === 404 && /Unhandled/.test(result.body)) unhandled.push(result.body);
    await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
  });
  page.on("dialog", d => d.dismiss());

  // Connect overlay (full-page, no module header). Already expected to be fine.
  await page.goto(base + "/index.html", { waitUntil: "networkidle" });
  await page.locator("#yardhub-github-connect-overlay").waitFor({ state: "visible", timeout: 30000 });
  await record(page, "fine-connect-overlay", "desktop", "#yardhub-github-connect-overlay", []);
  await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
  await page.click('#yardhub-github-connect-form button[type="submit"]');
  await page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 30000 });
  // PIN / first-owner gate (full-page). Already expected to be fine.
  await record(page, "fine-auth-pin-gate", "desktop", "#authGate .authbox, #authGate", []);
  await page.click("#firstDevBootstrapPanel summary");
  await page.fill("#devBootstrapPin", "2468"); await page.fill("#devBootstrapPinConfirm", "2468");
  await page.click("#initialiseDevBtn");
  await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
  await page.selectOption("#centralUsername", "DEV");
  for (const digit of "2468") await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
  await page.click("#unlockBtn");
  await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  await page.waitForTimeout(800);

  const toHub = async () => {
    await page.goto(base + "/index.html", { waitUntil: "networkidle" });
    await signInAgainIfAsked(page);
    await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
    await page.waitForTimeout(500);
  };
  const openDowntime = async () => {
    await page.click("#launchDowntimeBtn");
    await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 });
    await page.waitForTimeout(400);
  };
  const openMenu = async () => {
    if (!(await page.evaluate(() => document.querySelector("details.nav-menu")?.open))) {
      await page.click("details.nav-menu > summary");
    }
    await page.waitForTimeout(200);
  };

  // Seed the three daily checklist items from the user's photo, once.
  await openDowntime();
  await openMenu();
  await page.locator('.shell .nav[data-view="settings"]').click();
  await page.locator('[data-settings-open="dailyTasks"]').click();
  await page.locator("#dailyTaskPresetInput").waitFor({ state: "visible", timeout: 15000 });
  for (const task of ["DAILY INSPECTION", "PLANT CREW", "GREASED (TUE,THU)"]) {
    await page.fill("#dailyTaskPresetInput", task);
    await page.click("#addDailyTaskPresetBtn");
    await page.waitForFunction(name => {
      const msg = document.getElementById("dailyTaskPresetMsg")?.textContent || "";
      const list = document.getElementById("dailyTaskPresetList")?.textContent || "";
      return list.includes(name) || /Added /.test(msg);
    }, task, { timeout: 20000 });
  }
  // Settings sub-pages offer only BACK TO SETTINGS; BACK TO DOWNTIME then returns to the day screen.
  await page.click("#settingsPanelDailyTasks [data-settings-back]");
  await page.click("#returnMainMenu");
  await page.waitForTimeout(300);
  await openMenu();
  await page.locator('.shell .nav[data-view="weekly"]').click();
  await page.evaluate(() => { const d = document.querySelector("details.day-setup"); if (d) d.open = true; }); // DAILY CHECKLIST and CREW live inside DAY TO DAY
  await page.locator("#openDailyTasks").waitFor({ state: "visible", timeout: 15000 });

  // Create one downtime entry so the details pop-up can be opened later.
  await page.click("#addEntry");
  await page.locator("#entryModal.modalback.show").waitFor({ state: "visible", timeout: 10000 });
  await page.fill("#areaManual", "PICKING LINE");
  await page.fill("#reasonManual", "BLOCKAGE");
  await page.fill("#durationHours", "0");
  await page.fill("#durationMinutes", "15");
  await page.click("#saveEntry");
  await page.waitForFunction(() => !document.getElementById("entryModal")?.classList.contains("show"), null, { timeout: 20000 });

  for (const [label, viewport] of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await toHub();

    // Launcher has no pop-up over its hero; snapshot the screen as already-fine context.
    await shot(page, "fine-launcher-" + label);

    // DAILY is not an open module yet (tile locked / coming later). Record that fact.
    if (label === "desktop") {
      const daily = await page.evaluate(() => {
        const tile = document.getElementById("launchCheckSheetsBtn") || document.querySelector('[data-app="check-sheets"], #launchDailyBtn');
        const locked = tile ? tile.classList.contains("yard-tile-locked") || tile.disabled : null;
        return { present: !!tile, locked, label: tile?.textContent?.replace(/\s+/g, " ").trim() || null };
      });
      findings.push({ id: "daily-module", viewport: label, found: false, covered: false, skipped: true, reason: "DAILY has no pop-ups yet", daily });
    }

    await openDowntime();

    // 1. The exact checklist pop-up from the user photo.
    await page.evaluate(() => { const d = document.querySelector("details.day-setup"); if (d) d.open = true; }); // DAILY CHECKLIST and CREW live inside DAY TO DAY
    await page.click("#openDailyTasks");
    await page.locator("#dailyTasksModal.modalback.show .daily-tasks-modal").waitFor({ state: "visible", timeout: 10000 });
    await record(page, "downtime-checklist", label, "#dailyTasksModal.show .daily-tasks-modal, #dailyTasksModal.show .modal");
    await closeUi(page);

    // 2. Add downtime entry.
    await page.click("#addEntry");
    await page.locator("#entryModal.modalback.show .modal").waitFor({ state: "visible", timeout: 10000 });
    await record(page, "downtime-add-entry", label, "#entryModal.show .modal");
    await closeUi(page);

    // 3. Entry details.
    const hasEntry = await page.evaluate(() => /PICKING LINE|BLOCKAGE/.test(document.getElementById("entriesBody")?.textContent || ""));
    if (!hasEntry) {
      await page.click("#addEntry");
      await page.locator("#entryModal.modalback.show .modal").waitFor({ state: "visible", timeout: 10000 });
      await page.fill("#areaManual", "PICKING LINE");
      await page.fill("#reasonManual", "BLOCKAGE");
      await page.fill("#durationMinutes", "15");
      await page.click("#saveEntry");
      await page.waitForFunction(() => !document.getElementById("entryModal")?.classList.contains("show"), null, { timeout: 20000 });
    }
    const entryBtn = page.locator("#entriesBody [data-detail], #entriesBody .entrytile");
    if (await entryBtn.count()) await entryBtn.first().click();
    try {
      await page.locator("#detailsModal.modalback.show .modal").waitFor({ state: "visible", timeout: 8000 });
      await record(page, "downtime-entry-details", label, "#detailsModal.show .modal");
    } catch {
      // Same .modalback stacking as the other DOWNTIME pop-ups; still measure if the row click missed.
      await page.evaluate(() => document.getElementById("detailsModal")?.classList.add("show"));
      try {
        await page.locator("#detailsModal.modalback.show .modal").waitFor({ state: "visible", timeout: 4000 });
        await record(page, "downtime-entry-details", label, "#detailsModal.show .modal");
      } catch {
        findings.push({ id: "downtime-entry-details", viewport: label, found: false, covered: false, reason: "could not open details modal" });
      }
    }
    await closeUi(page);

    // 4. Operator on duty.
    const opBtn = page.locator("#openDailyOperator");
    if (await opBtn.isVisible() && await opBtn.isEnabled()) {
      await opBtn.click();
      await page.locator("#dailyOperatorModal.modalback.show .modal").waitFor({ state: "visible", timeout: 10000 });
      await record(page, "downtime-operator", label, "#dailyOperatorModal.show .modal");
    } else {
      await page.evaluate(() => document.getElementById("dailyOperatorModal")?.classList.add("show"));
      await page.locator("#dailyOperatorModal.modalback.show .modal").waitFor({ state: "visible", timeout: 5000 });
      await record(page, "downtime-operator", label, "#dailyOperatorModal.show .modal");
    }
    await closeUi(page);

    // 5. Crew switchboard (appended to body at z-index 10020; expected already fine).
    await page.evaluate(() => { const d = document.querySelector("details.day-setup"); if (d) d.open = true; }); // DAILY CHECKLIST and CREW live inside DAY TO DAY
    await page.click("#crewSwitchboardBtn");
    await page.locator("#crewSwitchboardBackdrop:not([hidden]) .crew-switchboard-modal").waitFor({ state: "visible", timeout: 10000 });
    await record(page, "fine-downtime-crew-switchboard", label, "#crewSwitchboardBackdrop:not([hidden]) .crew-switchboard-modal");
    await closeUi(page);

    // 6. Weekly report preview (already z-index 30 vs header 20; confirm).
    await page.evaluate(() => {
      const modal = document.getElementById("reportPreviewModal");
      if (modal) { modal.classList.add("show"); modal.setAttribute("aria-hidden", "false"); }
    });
    await page.locator("#reportPreviewModal.modalback.show .modal").waitFor({ state: "visible", timeout: 5000 });
    await record(page, "downtime-report-preview", label, "#reportPreviewModal.show .modal");
    await closeUi(page);

    // 7. Leftover export-and-reset markup still uses .modalback (no open path in current UI).
    await page.evaluate(() => document.getElementById("resetModal")?.classList.add("show"));
    await page.locator("#resetModal.modalback.show .modal").waitFor({ state: "visible", timeout: 5000 });
    await record(page, "downtime-reset-markup", label, "#resetModal.show .modal");
    await closeUi(page);

    // 8. Plant overview overlay (z-index 10020; expected already fine).
    await openMenu();
    await page.locator(".shell .overview-link").click();
    await page.waitForTimeout(400);
    const overviewVisible = await page.evaluate(() => {
      const el = document.getElementById("overviewOverlay");
      return !!el && !el.hidden;
    });
    if (overviewVisible) {
      await record(page, "fine-downtime-overview", label, "#overviewOverlay");
    } else {
      findings.push({ id: "fine-downtime-overview", viewport: label, found: false, covered: false, reason: "overview did not open" });
    }
    await closeUi(page);
    await page.keyboard.press("Escape").catch(() => {});

    // GATELOG: New Visit modal (z-index 10050; expected already fine).
    await toHub();
    await page.click("#launchGatelogBtn");
    await page.locator(".gatelog-hero").waitFor({ state: "visible", timeout: 30000 });
    await page.waitForTimeout(600);
    await page.click("#gatelogNewVisit");
    await page.locator("#gatelogModal:not([hidden]) .gatelog-modal-window").waitFor({ state: "visible", timeout: 10000 });
    await record(page, "fine-gatelog-new-visit", label, "#gatelogModal:not([hidden]) .gatelog-modal-window", [".gatelog-hero"]);
    await closeUi(page);

    // STAFF MANAGEMENT / HUB SETTINGS: user, role, and directory modals (z-index 10000; expected already fine).
    await toHub();
    await page.click("#launchStaffManagementBtn");
    await page.waitForTimeout(1200);
    // Add USER modal.
    if (await page.locator("#yardHubUserAdd").isVisible()) {
      await page.click("#yardHubUserAdd");
    } else if (await page.locator("#yardHubSettingsUsers").isVisible()) {
      await page.click("#yardHubSettingsUsers");
      await page.locator("#yardHubUserAdd").waitFor({ state: "visible", timeout: 10000 });
      await page.click("#yardHubUserAdd");
    }
    try {
      await page.locator("#yardHubUserModal:not([hidden])").waitFor({ state: "visible", timeout: 8000 });
      await record(page, "fine-staff-add-user", label, "#yardHubUserModal:not([hidden]) .yard-hub-user-form, #yardHubUserModal:not([hidden])", [".yard-hub-settings-heading", ".yard-hero"]);
    } catch {
      findings.push({ id: "fine-staff-add-user", viewport: label, found: false, covered: false, reason: "add-user modal did not open" });
    }
    await closeUi(page);

    // Worksite role modal (same stacking as ADD USER; open from Access and Rights).
    const homeBtn = page.locator("[data-yard-settings-home]").first();
    if (await homeBtn.isVisible().catch(() => false)) {
      await homeBtn.click();
      await page.waitForTimeout(300);
    }
    if (await page.locator("#yardHubSettingsRoles").isVisible().catch(() => false)) {
      await page.click("#yardHubSettingsRoles");
      await page.waitForTimeout(400);
    }
    if (await page.locator("#yardHubRoleAdd").isVisible().catch(() => false)) {
      await page.click("#yardHubRoleAdd");
      try {
        await page.locator("#yardHubRoleModal:not([hidden])").waitFor({ state: "visible", timeout: 8000 });
        await record(page, "fine-staff-worksite-role", label, "#yardHubRoleModal:not([hidden]) .yard-hub-user-form, #yardHubRoleModal:not([hidden])", [".yard-hub-settings-heading"]);
      } catch {
        findings.push({ id: "fine-staff-worksite-role", viewport: label, found: false, covered: false, reason: "role modal did not open" });
      }
      await closeUi(page);
    } else if (label === "desktop") {
      findings.push({ id: "fine-staff-worksite-role", viewport: label, found: false, covered: false, skipped: true, reason: "CREATE WORKSITE ROLE button not visible" });
    }

    // Staff directory profile modal (workspace).
    const openedProfile = await page.evaluate(() => {
      if (typeof window.launchStaffWorkspace === "function") {
        window.launchStaffWorkspace();
        return true;
      }
      return false;
    });
    if (openedProfile) {
      await page.waitForTimeout(700);
      const addStaff = page.locator("#addStaffBtn");
      if (await addStaff.isVisible().catch(() => false)) {
        await addStaff.click();
        try {
          await page.locator("#staffModalBackdrop:not([hidden]) .staff-modal").waitFor({ state: "visible", timeout: 8000 });
          await record(page, "fine-staff-profile", label, "#staffModalBackdrop:not([hidden]) .staff-modal", [".side.downtime-hero", ".yard-hub-settings-heading"]);
        } catch {
          findings.push({ id: "fine-staff-profile", viewport: label, found: false, covered: false, reason: "staff profile modal did not open" });
        }
        await closeUi(page);
      } else if (label === "desktop") {
        findings.push({ id: "fine-staff-profile", viewport: label, found: false, covered: false, skipped: true, reason: "staff add button not visible in this workspace" });
      }
    }

    // User remove modal: open only if a cancel/close control exists, never confirm removal.
    await toHub();
    await page.click("#launchStaffManagementBtn");
    await page.waitForTimeout(800);
    if (await page.locator("#yardHubSettingsUsers").isVisible()) {
      await page.click("#yardHubSettingsUsers");
      await page.waitForTimeout(400);
    }
    const removeBtn = page.locator("#yardHubUsersList button:has-text('REMOVE'), #yardHubUsersList button:has-text('DELETE')").first();
    if (await removeBtn.count()) {
      await removeBtn.click();
      try {
        await page.locator("#yardHubUserRemoveModal:not([hidden])").waitFor({ state: "visible", timeout: 6000 });
        await record(page, "fine-staff-user-remove", label, "#yardHubUserRemoveModal:not([hidden]) .yard-hub-user-form, #yardHubUserRemoveModal:not([hidden])", [".yard-hub-settings-heading"]);
        // Close without confirming.
        const cancel = page.locator("#yardHubUserRemoveCancel");
        if (await cancel.count()) await cancel.click();
        else await closeUi(page);
      } catch {
        findings.push({ id: "fine-staff-user-remove", viewport: label, found: false, covered: false, reason: "remove modal did not open" });
        await closeUi(page);
      }
    } else if (label === "desktop") {
      findings.push({ id: "fine-staff-user-remove", viewport: label, found: false, covered: false, skipped: true, reason: "no existing user remove target (DEV only)" });
    }

    // R&M opens in the page (its own frame). Open a hero-adjacent overlay (PDF EXPORTS).
    await toHub();
    const rmView = frameView(page, await openRmInPage(page)); // R&M opens in the page, no navigation
    await rmView.waitForTimeout(1200);
    if (await rmView.locator("#openReports").isVisible()) {
      await rmView.click("#openReports");
      try {
        await rmView.locator("#exportsOverlay.overlay.open .dialog, #exportsOverlay .dialog").waitFor({ state: "visible", timeout: 8000 });
        // Some overlays use .open, others toggle display.
        const vis = await rmView.evaluate(() => {
          const el = document.getElementById("exportsOverlay");
          if (!el) return false;
          const st = getComputedStyle(el);
          return st.display !== "none" && st.visibility !== "hidden";
        });
        if (!vis) {
          await rmView.evaluate(() => {
            const el = document.getElementById("exportsOverlay");
            if (el) { el.classList.add("open"); el.style.display = "grid"; }
          });
        }
        await record(rmView, "fine-rm-pdf-exports", label, "#exportsOverlay .dialog", ["header.hero", ".hero"]);
      } catch {
        // Fallback: force-show the markup so stacking can still be measured.
        await rmView.evaluate(() => {
          const el = document.getElementById("exportsOverlay") || document.getElementById("reportOverlay");
          if (el) { el.classList.add("open"); el.style.display = "grid"; }
        });
        const sel = "#exportsOverlay.open .dialog, #reportOverlay.open .dialog, #exportsOverlay .dialog";
        try {
          await rmView.locator(sel).first().waitFor({ state: "visible", timeout: 4000 });
          await record(rmView, "fine-rm-pdf-exports", label, sel, ["header.hero", ".hero"]);
        } catch {
          findings.push({ id: "fine-rm-pdf-exports", viewport: label, found: false, covered: false, reason: "R&M overlay did not open" });
        }
      }
    }
    await closeUi(page);
  }

  const covered = findings.filter(f => f.covered);
  const missingRequired = findings.filter(f => f.id === "downtime-checklist" && !f.found);
  console.log("Header-overlay audit:");
  for (const f of findings) {
    const status = f.skipped ? "SKIP" : (!f.found ? "NOT-OPENED" : (f.covered ? "COVERED" : "OK"));
    console.log("  " + status + "  " + f.id + " @ " + f.viewport + (f.reason ? " — " + f.reason : "") + (f.covers ? " " + JSON.stringify(f.covers) : ""));
  }

  if (!RECORD_ONLY) {
    assert.deepEqual(missingRequired, [], "The DOWNTIME checklist pop-up must open so the regression can be tested");
    assert.deepEqual(covered, [], "Header covered a pop-up: " + covered.map(f => f.id + "@" + f.viewport + " " + JSON.stringify(f.covers)).join(" | "));
    const checklistOk = findings.filter(f => f.id === "downtime-checklist" && f.found && !f.covered);
    assert.equal(checklistOk.length, VIEWPORTS.length, "Checklist must be fully above the header at every viewport");
    assert.deepEqual(external, [], "External requests: " + external.join(", "));
    assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
    console.log("PASS: module headers do not cover pop-up windows (DOWNTIME checklist and app-wide audit)");
  } else {
    console.log("RECORD_ONLY: " + covered.length + " covered case(s), " + findings.length + " total records. Screenshots in " + SHOTS);
  }
} finally {
  await browser.close(); server.close();
}
