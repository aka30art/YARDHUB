// USER provisioning + permanent single-USER removal against an in-memory fake GitHub.
// No real GitHub account, token or repository is used.
// Env: DIST (default dist), SHOTS (optional screenshot folder).
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage, rmFrame } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve(process.env.DIST || "dist");
const SHOTS = process.env.SHOTS ? path.resolve(process.env.SHOTS) : "";
const REPO = "YARDHUB-USER-DATA", TOKEN = "fake-user-lifecycle-token-for-local-tests-only";
const TABLES = "database/yardhub-primary/tables/";
const BANK = TABLES + "downtime_central_bank.json";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const gh = createFakeGitHubMulti();
gh.addRepository(REPO);
gh.addToken(TOKEN, { repos: [REPO], contents: "write" });
let remoteEdits = 0;
function remoteEditTable(table, mutate) {
  const url = "https://api.github.com/repos/" + gh.owner + "/" + REPO + "/contents/" + TABLES + table + ".json";
  const headers = { authorization: "Bearer " + TOKEN };
  const current = JSON.parse(gh.handle("GET", url, null, headers).body);
  const doc = JSON.parse(Buffer.from(current.content, "base64").toString("utf8"));
  mutate(doc.rows);
  const put = gh.handle("PUT", url, { message: "seed " + table, sha: current.sha, content: Buffer.from(JSON.stringify(doc) + " ".repeat(++remoteEdits)).toString("base64") }, headers);
  assert.ok(put.status === 200, "seed committed " + put.body);
}
function remoteEditBank(mutate) { remoteEditTable("downtime_central_bank", rows => mutate(rows[0].payload)); }
const table = name => JSON.parse(gh.readFile(REPO, TABLES + name + ".json")).rows;
const bank = () => JSON.parse(gh.readFile(REPO, BANK)).rows[0].payload;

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
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(() => {
    window.YARDHUB_GITHUB_AUTO_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
    window.YARDHUB_AUTO_REFRESH_INTERVAL_MS = 60 * 60 * 1000;
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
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

  // Stations created in Station Manager get generated IDs (station-<time>-<n>), not station-1…6.
  remoteEditBank(p => {
    p.appData = p.appData || {};
    p.appData.stationConfig = [["Station 1","WOOD"],["Station 2","WOOD"],["Station 3","METAL"],["Station 4","METAL"],["Station 5","GENERAL"],["Station 6","GENERAL"]]
      .map(([name, category], i) => ({ id: "station-1764400000000-" + i, name, category, active: true, aliases: [] }));
  });

  await page.selectOption("#centralUsername", "DEV");
  for (const digit of "2468") await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
  await page.click("#unlockBtn");
  await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  await page.waitForTimeout(800);

  const openUsers = async () => {
    await page.goto(base + "/index.html", { waitUntil: "networkidle" });
    await signInAgainIfAsked(page);
    await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
    await page.locator("#launchStaffManagementBtn").click();
    await page.locator("#yardHubSettingsUsers").waitFor({ state: "visible", timeout: 30000 });
    await page.click("#yardHubSettingsUsers");
    await page.locator("#yardHubUsersList .yard-hub-user-row").first().waitFor({ state: "visible", timeout: 30000 });
    await page.waitForTimeout(300);
  };
  const status = () => page.evaluate(() => document.getElementById("yardHubSettingsStatus")?.textContent || "");
  const roleId = name => table("yard_roles").find(r => r.name === name)?.id;
  const addUser = async (username, displayName, { active = true, station = "" } = {}) => {
    await page.click("#yardHubUserAdd");
    await page.locator("#yardHubUserModal").waitFor({ state: "visible" });
    await page.fill("#yardHubUserUsername", username);
    await page.fill("#yardHubUserDisplay", displayName);
    await page.selectOption("#yardHubUserYardRole", roleId("Main Operator"));
    await page.fill("#yardHubUserPin", "1357");
    if (station) await page.fill("#yardHubStaffStation", station);
    if (!active) await page.uncheck("#yardHubUserEnabled");
    await page.click("#yardHubUserSave");
    await page.waitForFunction(() => !document.getElementById("yardHubUserSave")?.disabled, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    const text = await status();
    if (!(await page.locator("#yardHubUserModal").isHidden())) await page.click("#yardHubUserCancel");
    return text;
  };
  const user = name => bank().users.find(u => u.username === name);

  // 1. The six STAFF operational roles are preset canonical Worksite Roles.
  await openUsers();
  const PRESETS = ["Manager", "Mechanic", "Picking Line Crew", "Floor Crew", "Gateman", "Main Operator"];
  const roles = table("yard_roles");
  assert.deepEqual(roles.map(r => r.name).sort(), [...PRESETS].sort(), "six preset Worksite Roles created once");
  assert.ok(roles.every(r => r.status === "ACTIVE"), "preset roles are ACTIVE");
  const perms = table("yard_role_department_permissions");
  for (const role of roles) assert.equal(perms.filter(p => p.yard_role_id === role.id).length, 5, role.name + " has five department records");
  await page.click("#yardHubUserAdd");
  const options = await page.locator("#yardHubUserYardRole option").allTextContents();
  assert.deepEqual(options.slice(1).sort(), [...PRESETS].sort(), "ADD USER lists the six preset roles: " + options.join(", "));
  assert.equal(options[0], "SELECT A WORKSITE ROLE");
  const modalText = await page.locator("#yardHubUserModal").innerText();
  assert.doesNotMatch(modalText, /YARD ROLE|YARD HUB|YARDHUB/i, "ADD USER shows Worksite Role copy");
  assert.match(modalText, /JOB ROLE \(SETS WHAT THEY CAN OPEN\)/);
  if (SHOTS) { await mkdir(SHOTS, { recursive: true }); await page.screenshot({ path: SHOTS + "/worksite-roles-add-user.png" }); }
  await page.click("#yardHubUserCancel");
  await openUsers();
  assert.equal(table("yard_roles").length, 6, "presets are not duplicated on reload");

  // 2. Create an active USER with an assigned station (Station Manager IDs).
  const first = await addUser("jan", "Jan", { station: "Station 2 · WOOD" });
  assert.match(first, /VERIFIED FROM THE PRIVATE GITHUB REPOSITORY/, first);
  assert.equal(user("jan").status, "ACTIVE");
  assert.equal(bank().staff.profiles.Jan.station, "Station 2 · WOOD", "station saved on the new STAFF profile");

  // 3. Pending USER, then a DOWNTIME settings save, then COMPLETE SETUP (the occupied-name bug).
  const pending = await addUser("ola", "Ola", { active: false });
  assert.match(pending, /PENDING/, pending);
  await page.goto(base + "/index.html", { waitUntil: "networkidle" });
  await signInAgainIfAsked(page);
  await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  await page.click("#launchDowntimeBtn"); await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 });
  await page.click("details.nav-menu > summary");
  await page.locator('.shell .nav[data-view="settings"]').click();
  await page.locator('[data-settings-open="areas"]').click();
  await page.fill("#newAreaPreset", "AREA X"); await page.click("#addAreaPresetBtn");
  await page.waitForFunction(() => /Added area AREA X/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 });
  assert.equal(Object.hasOwn(bank().appData.operatorProfiles || {}, "Ola"), false, "pending STAFF is not mirrored into the DOWNTIME copy");
  // Data already affected before this fix: the pending profile was mirrored into appData.operatorProfiles.
  remoteEditBank(p => { p.appData.operatorProfiles.Ola = structuredClone(p.staff.profiles.Ola); });
  await openUsers();
  await page.locator('#yardHubUsersList .yard-hub-user-row[data-username="ola"] button:has-text("COMPLETE SETUP")').click();
  await page.waitForFunction(() => /ACCOUNT RE-ENABLED|became occupied|already exists|Unable/i.test(document.getElementById("yardHubSettingsStatus")?.textContent || ""), null, { timeout: 30000 });
  const completed = await status();
  assert.doesNotMatch(completed, /became occupied/, completed);
  assert.equal(user("ola").status, "ACTIVE", "pending USER activates: " + completed);
  assert.equal(user("ola").enabled, true);
  assert.ok(bank().staff.roster.includes("Ola") && bank().appData.operatorProfiles.Ola.status === "ACTIVE");

  // 4. A display name used by another STAFF is still rejected with the clear message.
  const dup = await addUser("jan2", "jan");
  assert.match(dup, /STAFF display name already exists/, dup);
  assert.equal(user("jan2"), undefined);

  // 5. Station 1-6 assignment from the STAFF profile editor.
  await page.goto(base + "/index.html", { waitUntil: "networkidle" });
  await signInAgainIfAsked(page);
  await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  await page.evaluate(() => window.launchStaffWorkspace());
  await page.locator("#staffRosterList").waitFor({ state: "visible", timeout: 30000 });
  const editJan = page.locator('#staffRosterList button[aria-label="Edit staff profile for Jan"]');
  await editJan.waitFor({ state: "visible", timeout: 30000 });
  if (await editJan.isDisabled()) { await page.locator("#staffRefreshBtn").click(); await page.waitForTimeout(1500); }
  await editJan.click();
  await page.locator("#smStation").waitFor({ state: "visible" });
  const visible = await page.evaluate(() => [...document.querySelectorAll("#smStation option")].filter(o => !o.hidden).map(o => o.textContent));
  assert.deepEqual(visible, ["UNASSIGNED", "Station 1 · WOOD", "Station 2 · WOOD", "Station 3 · METAL", "Station 4 · METAL", "Station 5 · GENERAL", "Station 6 · GENERAL"], "Stations 1-6 are assignable: " + visible.join(", "));
  const staffText = await page.locator(".staff-modal").first().innerText();
  assert.doesNotMatch(staffText, /YARD ROLE/i); assert.match(staffText, /WORKSITE ROLE/i);
  await page.selectOption("#smStation", "Station 4 · METAL");
  if (SHOTS) await page.screenshot({ path: SHOTS + "/staff-station-assign.png" });
  await page.click("#smSave");
  await page.waitForFunction(() => /updated/.test(document.getElementById("staffAdminMsg")?.textContent || ""), null, { timeout: 30000 });
  assert.equal(bank().staff.profiles.Jan.station, "Station 4 · METAL", "station assignment saved to GitHub");

  // 6. Permanent removal of one USER.
  remoteEditTable("downtime_central_sessions", rows => rows.push({ token_hash: "f".repeat(64), username: "jan", expires_at: new Date(Date.now() + 3600e3).toISOString() }));
  await openUsers();
  assert.equal(await page.locator('#yardHubUsersList .yard-hub-user-row[data-username="DEV"] button:has-text("REMOVE")').count(), 0, "no REMOVE on DEV (also the signed-in user)");
  const removeJan = page.locator('#yardHubUsersList .yard-hub-user-row[data-username="jan"] button:has-text("REMOVE")');
  assert.equal(await removeJan.count(), 1, "REMOVE control on an ordinary USER");
  if (SHOTS) await page.screenshot({ path: SHOTS + "/users-remove-control.png" });
  await removeJan.click();
  await page.locator("#yardHubUserRemoveModal").waitFor({ state: "visible" });
  assert.match(await page.locator("#yardHubUserRemoveModal").innerText(), /TYPE jan TO CONFIRM/);
  assert.equal(await page.locator("#yardHubUserRemoveExecute").isDisabled(), true, "disabled before confirmation");
  await page.fill("#yardHubUserRemoveConfirm", "JAN");
  assert.equal(await page.locator("#yardHubUserRemoveExecute").isDisabled(), true, "case must match");
  await page.fill("#yardHubUserRemoveConfirm", "jan");
  assert.equal(await page.locator("#yardHubUserRemoveExecute").isDisabled(), false);
  if (SHOTS) await page.screenshot({ path: SHOTS + "/users-remove-confirm.png" });
  await page.click("#yardHubUserRemoveExecute");
  await page.waitForFunction(() => /PERMANENTLY REMOVED|Unable|not|cannot/i.test(document.getElementById("yardHubSettingsStatus")?.textContent || ""), null, { timeout: 30000 });
  const removed = await status();
  assert.match(removed, /USER jan PERMANENTLY REMOVED/, removed);
  assert.equal(user("jan"), undefined, "USER deleted");
  const janStaff = bank().staff.profiles.Jan;
  assert.equal(janStaff.status, "ARCHIVED", "active STAFF archived, not deleted");
  assert.equal(janStaff.linkedUserId, undefined, "STAFF unlinked from the removed USER");
  assert.ok(janStaff.staffId && bank().staff.roster.includes("Jan"), "STAFF history kept");
  assert.equal(table("downtime_central_sessions").some(x => x.username === "jan"), false, "sessions revoked");
  assert.ok(table("yard_role_assignments").filter(x => x.staff_id === janStaff.staffId).every(x => x.status === "REVOKED"), "role assignment revoked");
  assert.equal(await page.locator('#yardHubUsersList .yard-hub-user-row[data-username="jan"]').count(), 0);
  // Removed user cannot sign in.
  const login = await page.evaluate(async () => { try { await window.DowntimeCentral.listUsers(); return (await window.DowntimeCentral.listUsers()).users.map(u => u.username); } catch (e) { return String(e.message); } });
  assert.ok(Array.isArray(login) && !login.includes("jan"), "jan no longer listed for sign-in: " + login);

  // A pending USER's STAFF pair is deleted with it.
  await addUser("kim", "Kim", { active: false });
  await page.locator('#yardHubUsersList .yard-hub-user-row[data-username="kim"] button:has-text("REMOVE")').click();
  await page.fill("#yardHubUserRemoveConfirm", "kim");
  await page.click("#yardHubUserRemoveExecute");
  await page.waitForFunction(() => /USER kim PERMANENTLY REMOVED/.test(document.getElementById("yardHubSettingsStatus")?.textContent || ""), null, { timeout: 30000 });
  assert.equal(user("kim"), undefined);
  assert.equal(Object.hasOwn(bank().staff.profiles, "Kim"), false, "pending STAFF pair deleted");
  // The name can be used again.
  assert.match(await addUser("kim", "Kim"), /VERIFIED FROM THE PRIVATE GITHUB REPOSITORY/);

  // Server refusals: DEV / signed-in user, wrong confirmation, stale version.
  const refusals = await page.evaluate(async () => {
    const C = window.DowntimeCentral; const s = await C.state(); const users = s.payload.users;
    const dev = users.find(u => u.username === "DEV"), ola = users.find(u => u.username === "ola");
    const attempt = async (...a) => { try { await C.removeUserStaff(...a); return "OK"; } catch (e) { return String(e.message); } };
    return {
      dev: await attempt(dev.userId, "DEV", "DEV", Number(s.version)),
      wrong: await attempt(ola.userId, "ola", "OLA", Number(s.version)),
      stale: await attempt(ola.userId, "ola", "ola", Number(s.version) - 1),
    };
  });
  assert.match(refusals.dev, /DEV root account cannot be removed/, refusals.dev);
  assert.match(refusals.wrong, /Type the username ola exactly/, refusals.wrong);
  assert.match(refusals.stale, /changed/i, refusals.stale);
  assert.equal(user("ola").status, "ACTIVE", "refused removals change nothing");

  const visibleText = await page.locator("body").innerText();
  assert.doesNotMatch(visibleText, /YARD ROLE|YARD HUB|YARDHUB/i, "no YARD ROLE / YARD HUB copy on screen");
  assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
  console.log("PASS: USER provisioning (pending activation after a settings save), preset Worksite Roles, Stations 1-6 assignment and permanent single-USER removal");
} finally {
  await browser.close(); server.close();
}
