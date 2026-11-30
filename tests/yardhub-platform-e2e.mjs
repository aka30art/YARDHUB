// End-to-end Chromium test of multi-company (platform) mode against an in-memory fake
// GitHub API with several repositories and per-token access. No real GitHub account,
// token or repository is used, and no request may leave for any other host.
// The published dist/ is served unchanged, except that /platform-config.js is replaced
// by an enabled test configuration (what the Pages build writes when the secrets exist).
import assert from "node:assert/strict";
import { signInAgainIfAsked, rmFrame } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve("dist");
const SHOTS = "ci-screens/multi-company";
await mkdir(SHOTS, { recursive: true });
const PLATFORM = "YARDHUB-PLATFORM";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml" };
const platformConfig = "export const YARDHUB_PLATFORM_CONFIG = Object.freeze(" + JSON.stringify({ enabled: true, owner: "aka30art", repo: PLATFORM, branch: "main", readToken: "read-token" }) + ");\n";

const gh = createFakeGitHubMulti();
gh.addRepository(PLATFORM);
gh.addRepository("YARDHUB-APP-DATA", { files: { "database/yardhub-primary/tables/downtime_central_bank.json": JSON.stringify({ rows: [{ id: 1, payload: { users: [{ username: "TESTUSER" }], staff: { roster: ["TEST STAFF"], profiles: {} }, appData: { areas: ["TEST AREA"] } } }] }) } });
gh.addToken("read-token", { repos: [PLATFORM], contents: "read" });
gh.addToken("registry-token", { repos: [PLATFORM], contents: "write" });
gh.addToken("creator-token", { repos: "all", contents: "none", creation: true });

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    if (pathname === "/platform-config.js") { res.writeHead(200, { "Content-Type": mime[".js"], "Cache-Control": "no-store" }); res.end(platformConfig); return; }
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

async function newPage(context, label) {
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(label + ": " + e.message));
  page.on("request", r => { const h = new URL(r.url()).host; if (!["127.0.0.1:" + server.address().port, "api.github.com", "github-native.invalid"].includes(h) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) external.push(r.url()); });
  await page.route("https://api.github.com/**", async route => {
    const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
    const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
    if (result.status === 404 && /Unhandled/.test(result.body)) unhandled.push(result.body);
    await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
  });
  return page;
}
const bank = repo => JSON.parse(gh.readFile(repo, "database/yardhub-primary/tables/downtime_central_bank.json") || "null")?.rows?.[0]?.payload;
const desktop = { viewport: { width: 1440, height: 1000 } };
try {
  // ------------------------------------------------------------ DEV ROOT
  const devContext = await browser.newContext(desktop);
  const dev = await newPage(devContext, "dev");
  await dev.goto(base + "/platform-admin.html", { waitUntil: "networkidle" });
  await dev.locator("#viewSetup").waitFor({ state: "visible", timeout: 30000 });
  const card = await dev.locator(".yardhub-github-connect-card").evaluate(el => { const s = getComputedStyle(el); return { borderTop: s.borderTopColor, radius: s.borderTopLeftRadius }; });
  assert.equal(card.borderTop, "rgb(255, 196, 0)"); assert.equal(card.radius, "14px");
  assert.equal(await dev.locator("#yardHub, #authGate").count(), 0, "DEV page has no PIN board or company modules");
  await dev.screenshot({ path: SHOTS + "/dev-setup-desktop.png", fullPage: true });

  // A read-only token is not enough to claim DEV ROOT.
  await dev.fill('#setupForm [name="username"]', "rootdev");
  await dev.fill('#setupForm [name="password"]', "dev-root-password-1");
  await dev.fill('#setupForm [name="passwordConfirm"]', "dev-root-password-1");
  await dev.fill('#setupForm [name="pin"]', "2580");
  await dev.fill('#setupForm [name="registryToken"]', "read-token");
  await dev.click('#setupForm button[type="submit"]');
  await dev.waitForFunction(() => document.getElementById("setupMessage").dataset.state === "error", null, { timeout: 60000 });
  assert.equal(gh.readFile(PLATFORM, "registry/dev-root.json"), null, "no DEV ROOT without a write-capable token");
  await dev.fill('#setupForm [name="registryToken"]', "registry-token");
  await dev.fill('#setupForm [name="creatorToken"]', "creator-token");
  await dev.click('#setupForm button[type="submit"]');
  await dev.locator("#viewLogin").waitFor({ state: "visible", timeout: 60000 });
  assert.doesNotMatch(gh.readFile(PLATFORM, "registry/dev-root.json"), /registry-token|creator-token|dev-root-password/);
  await dev.screenshot({ path: SHOTS + "/dev-login-desktop.png", fullPage: true });

  await dev.fill('#loginForm [name="username"]', "rootdev");
  await dev.fill('#loginForm [name="password"]', "dev-root-password-1");
  await dev.fill('#loginForm [name="pin"]', "2580");
  await dev.click('#loginForm button[type="submit"]');
  await dev.locator("#viewHome").waitFor({ state: "visible", timeout: 60000 });
  assert.equal(await dev.evaluate(() => Boolean(window.YARDHUB_GITHUB_STORE || window.DowntimeCentral)), false, "DEV home has no company data store");

  async function createCompany(name, username, password, token) {
    await dev.fill('#createForm [name="name"]', name);
    await dev.fill('#createForm [name="username"]', username);
    await dev.fill('#createForm [name="password"]', password);
    await dev.fill('#createForm [name="passwordConfirm"]', password);
    await dev.click("#createRepoBtn");
    await dev.waitForFunction(() => /Created private repository/.test(document.getElementById("createMessage").textContent) || document.getElementById("createMessage").dataset.state === "error", null, { timeout: 60000 });
    const text = await dev.locator("#createMessage").textContent();
    const repo = text.match(/aka30art\/(YARDHUB-C-[A-Z0-9-]+)/)?.[1];
    assert.ok(repo, "repository created: " + text);
    gh.addToken(token, { repos: [repo], contents: "write" }); // DEV makes the fine-grained token on GitHub
    await dev.fill('#createForm [name="companyToken"]', token);
    await dev.click("#registerBtn");
    await dev.waitForFunction(() => /is ready/.test(document.getElementById("createMessage").textContent) || document.getElementById("createMessage").dataset.state === "error", null, { timeout: 90000 });
    assert.match(await dev.locator("#createMessage").textContent(), /is ready/);
    return repo;
  }
  await dev.fill('#createForm [name="name"]', "Acme Recycling");
  await dev.fill('#createForm [name="username"]', "acme");
  await dev.dispatchEvent('#createForm [name="name"]', "input");
  await dev.screenshot({ path: SHOTS + "/dev-home-create-company-desktop.png", fullPage: true });
  const acmeRepo = await createCompany("Acme Recycling", "acme", "acme-company-password", "pat-acme");
  const bravoRepo = await createCompany("Bravo Metals", "bravo", "bravo-company-password", "pat-bravo");
  assert.equal(acmeRepo, "YARDHUB-C-ACME-RECYCLING"); assert.equal(bravoRepo, "YARDHUB-C-BRAVO-METALS");
  assert.equal(await dev.locator("#companyRows tr").count(), 2);
  for (const repo of [acmeRepo, bravoRepo]) {
    assert.deepEqual(bank(repo).users, [], repo + " has no users (no in-company DEV)");
    assert.deepEqual(bank(repo).appData, {}, repo + " has no copied data");
    assert.equal(gh.listFiles(repo).some(f => /TEST|storage\//.test(f)), false);
  }
  assert.doesNotMatch(gh.readFile(PLATFORM, "registry/companies.json"), /pat-acme|pat-bravo|company-password/, "company tokens and passwords only stored encrypted/hashed");

  // DEV management actions never touch company repositories.
  const logMark = gh.log.length;
  await dev.locator("#companyRows tr", { hasText: "Bravo Metals" }).getByRole("button", { name: "DISABLE" }).click();
  await dev.waitForFunction(() => /now disabled/.test(document.getElementById("listMessage").textContent), null, { timeout: 30000 });
  assert.deepEqual(gh.log.slice(logMark).filter(e => /YARDHUB-C-/i.test(e.path)), [], "disabling a company does not touch its repository");
  await dev.screenshot({ path: SHOTS + "/dev-home-companies-desktop.png", fullPage: true });

  // ------------------------------------------------------------ COMPANY LOGIN
  const coContext = await browser.newContext(desktop);
  const co = await newPage(coContext, "company");
  await co.goto(base + "/index.html", { waitUntil: "networkidle" });
  await co.locator(".yardhub-company-login-form").waitFor({ state: "visible", timeout: 30000 });
  assert.equal(await co.locator('[name="repo"]').count(), 0, "company mode shows company login, not the repository connect form");
  const loginCard = await co.locator(".yardhub-github-connect-card").evaluate(el => getComputedStyle(el).borderTopColor);
  assert.equal(loginCard, "rgb(255, 196, 0)");
  await co.screenshot({ path: SHOTS + "/company-login-desktop.png" });

  // Disabled company cannot sign in; wrong password cannot sign in.
  await co.fill('[name="companyUsername"]', "bravo"); await co.fill('[name="companyPassword"]', "bravo-company-password");
  await co.click('.yardhub-company-login-form button[type="submit"]');
  await co.waitForFunction(() => /disabled/i.test(document.querySelector("[data-yardhub-github-status]")?.textContent || ""), null, { timeout: 60000 });
  await co.fill('[name="companyUsername"]', "acme"); await co.fill('[name="companyPassword"]', "wrong-password-xyz");
  await co.click('.yardhub-company-login-form button[type="submit"]');
  await co.waitForFunction(() => /sign-in failed/i.test(document.querySelector("[data-yardhub-github-status]")?.textContent || ""), null, { timeout: 60000 });

  // Acme signs in -> USER + PIN screen for Acme, first OWNER prompt (named by the company).
  await co.fill('[name="companyPassword"]', "acme-company-password");
  await co.click('.yardhub-company-login-form button[type="submit"]');
  await co.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 90000 });
  assert.match(await co.locator("#yardhubCompanyBadge").textContent(), /Acme Recycling/);
  assert.match(await co.locator("#firstOwnerSummary").textContent(), /CREATE FIRST OWNER/);
  await co.click("#firstDevBootstrapPanel summary");
  await co.screenshot({ path: SHOTS + "/company-first-owner-desktop.png" });
  await co.fill("#firstOwnerUsername", "ANNA");
  await co.fill("#devBootstrapPin", "1357"); await co.fill("#devBootstrapPinConfirm", "1357");
  await co.click("#initialiseDevBtn");
  await co.waitForFunction(() => /First OWNER ANNA created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 60000 });
  assert.deepEqual(bank(acmeRepo).users.map(u => [u.username, u.tier]), [["ANNA", "OWNER"]]);
  assert.deepEqual(bank(bravoRepo).users, [], "Bravo untouched");
  await co.selectOption("#centralUsername", "ANNA");
  for (const digit of "1357") await co.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
  await co.click("#unlockBtn");
  await co.locator("#yardHub").waitFor({ state: "visible", timeout: 60000 });
  await co.screenshot({ path: SHOTS + "/company-launcher-desktop.png" });

  // Full app works against Acme's repository: add a DOWNTIME area.
  await co.click("#launchDowntimeBtn");
  await co.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 });
  await co.click("details.nav-menu > summary");
  await co.locator('[data-view="settings"]').first().click();
  await co.locator('[data-settings-open="areas"]').click();
  await co.fill("#newAreaPreset", "Acme Area");
  await co.click("#addAreaPresetBtn");
  await co.waitForFunction(() => /Added area Acme Area/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 60000 });
  assert.deepEqual(bank(acmeRepo).appData.areas, ["Acme Area"]);
  assert.equal(bank(bravoRepo).appData.areas, undefined, "Bravo never receives Acme data");

  // Staff Management opens for the custom-named first OWNER. After the reload the company is still
  // signed in (no company password) and the user signs in again with their PIN.
  await co.goto(base + "/index.html", { waitUntil: "networkidle" });
  assert.equal(await signInAgainIfAsked(co, { user: "ANNA", pin: "1357", timeout: 60000 }), "pin", "user is signed out after a reload; the company is not");
  await co.locator("#yardHub").waitFor({ state: "visible", timeout: 60000 });
  await co.locator("#launchStaffManagementBtn").click();
  await co.waitForTimeout(2500);
  assert.doesNotMatch(await co.locator("body").innerText(), /Unsupported (WS PILOT|YARD HUB) permission schema/i);
  await co.screenshot({ path: SHOTS + "/company-staff-management-desktop.png" });
  await co.click("#yardHubSettingsUsers");
  await co.waitForTimeout(2500);
  const usersView = await co.locator("body").innerText();
  assert.match(usersView, /ANNA/, "the first OWNER is listed in USERS");
  assert.doesNotMatch(usersView, /DEV authority is required|is required to maintain|Unsupported/i, "first OWNER can manage users");
  await co.screenshot({ path: SHOTS + "/company-users-desktop.png" });

  // The R&M address still works without re-entering the company password: it returns to the app,
  // the user signs in again and R&M opens in the page.
  await co.goto(base + "/repair-maintenance.html", { waitUntil: "networkidle" });
  await co.waitForURL(/index\.html/, { timeout: 60000 });
  await signInAgainIfAsked(co, { user: "ANNA", pin: "1357", timeout: 60000 });
  const coRm = await rmFrame(co, 60000);
  await coRm.waitForFunction(() => window.YARDHUB_GITHUB_CONNECTED === true, null, { timeout: 60000 });
  await coRm.locator("#selectorView").waitFor({ state: "visible", timeout: 60000 });
  assert.equal(await co.locator("#yardhub-github-connect-overlay").isVisible(), false);
  assert.equal(await co.locator(".yardhub-company-login-form").isVisible(), false, "company still signed in");

  // No plaintext token or password anywhere in browser storage; tab is company-scoped.
  const dump = await co.evaluate(() => {
    const all = [];
    for (const s of [localStorage, sessionStorage]) for (let i = 0; i < 100000; i++) { const k = Object.getPrototypeOf(s).key.call(s, i); if (k === null) break; all.push(k + "=" + s.getItem(k)); }
    return { active: window.YARDHUB_STORAGE_SCOPE.activeCompany(), text: all.join("\n") };
  });
  assert.ok(dump.active, "tab is scoped to the signed-in company");
  assert.doesNotMatch(dump.text, /pat-acme|acme-company-password/, "no plaintext company token or password in browser storage");

  // Requests made with Acme's token: Acme's repository, plus isolation probes only.
  const acmeRequests = gh.log.filter(e => e.token === "pat-acme");
  for (const e of acmeRequests) assert.ok(/^\/repos\/aka30art\/YARDHUB-C-ACME-RECYCLING(\/|$)/i.test(e.path) || e.path === "/user/repos" || /^\/repos\/aka30art\/YARDHUB-(PLATFORM|C-BRAVO-METALS)$/i.test(e.path), "Acme token used for " + e.path);
  assert.equal(acmeRequests.some(e => /YARDHUB-C-BRAVO-METALS\//i.test(e.path)), false, "Acme never reads Bravo files");

  // Log out company: session and the company scope are removed from this browser.
  await co.goto(base + "/index.html", { waitUntil: "networkidle" });
  await signInAgainIfAsked(co, { user: "ANNA", pin: "1357", timeout: 60000 });
  await co.locator("#yardHub").waitFor({ state: "visible", timeout: 60000 });
  await co.evaluate(() => window.YARDHUB_PLATFORM_LOGOUT());
  await co.locator(".yardhub-company-login-form").waitFor({ state: "visible", timeout: 60000 });
  const after = await co.evaluate(() => {
    const raw = [];
    for (const s of [localStorage, sessionStorage]) {
      // window.localStorage.key() only lists the current scope; check the real keys.
      const len = Object.getOwnPropertyDescriptor(Storage.prototype, "length");
      raw.push(JSON.stringify(Object.keys(s)));
    }
    return { active: window.YARDHUB_STORAGE_SCOPE.activeCompany(), connected: window.YARDHUB_GITHUB_CONNECTED === true, store: Boolean(window.YARDHUB_GITHUB_STORE), raw: raw.join(" ") };
  });
  assert.equal(after.active, null); assert.equal(after.connected, false); assert.equal(after.store, false);
  assert.doesNotMatch(after.raw, /co\.|Acme Area|ANNA/, "no Acme keys left after logout");

  // DEV re-enables Bravo; Bravo signs in and sees none of Acme's users or data.
  await dev.locator("#companyRows tr", { hasText: "Bravo Metals" }).getByRole("button", { name: "ENABLE" }).click();
  await dev.waitForFunction(() => /now active/.test(document.getElementById("listMessage").textContent), null, { timeout: 30000 });
  await co.fill('[name="companyUsername"]', "bravo"); await co.fill('[name="companyPassword"]', "bravo-company-password");
  await co.click('.yardhub-company-login-form button[type="submit"]');
  await co.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 90000 });
  assert.match(await co.locator("#yardhubCompanyBadge").textContent(), /Bravo Metals/);
  assert.equal((await co.locator("#centralUsername option").allTextContents()).includes("ANNA"), false, "Bravo does not see Acme users");
  const bravoDump = await co.evaluate(() => { const all = []; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < 100000; i++) { const k = Object.getPrototypeOf(s).key.call(s, i); if (k === null) break; all.push(k + "=" + s.getItem(k)); } return all.join("\n"); });
  assert.doesNotMatch(bravoDump, /Acme Area|ANNA|pat-acme/, "no Acme data left in Bravo's browser");
  assert.equal(gh.log.filter(e => e.token === "pat-bravo" && /YARDHUB-C-ACME-RECYCLING\//i.test(e.path)).length, 0, "Bravo never reads Acme files");

  // A browser that already has a working single-company connection keeps it, even with
  // platform mode on: it is not moved onto company login until it disconnects.
  gh.addToken("legacy-test-token", { repos: ["YARDHUB-APP-DATA"], contents: "write" });
  const legacyContext = await browser.newContext(desktop);
  const legacy = await newPage(legacyContext, "legacy");
  await legacy.goto(base + "/index.html", { waitUntil: "domcontentloaded" });
  await legacy.evaluate(() => { localStorage.setItem("yardhub:github-data-connection:v1", JSON.stringify({ owner: "aka30art", repo: "YARDHUB-APP-DATA", branch: "main", token: "legacy-test-token", writeAccessVerified: true })); });
  await legacy.goto(base + "/index.html", { waitUntil: "networkidle" });
  await legacy.locator("#yardhub-github-connect-overlay").waitFor({ state: "hidden", timeout: 60000 });
  assert.equal(await legacy.locator(".yardhub-company-login-form").count(), 0, "single-company browser is not sent to company login");
  await legacy.waitForFunction(() => window.YARDHUB_GITHUB_CONNECTED === true, null, { timeout: 60000 });
  assert.equal(await legacy.evaluate(() => window.YARDHUB_ACTIVE_COMPANY), null, "not a company session");
  assert.ok(gh.log.some(e => e.token === "legacy-test-token" && /^\/repos\/aka30art\/YARDHUB-APP-DATA\/git\//.test(e.path)), "connected to its existing single-company repository");
  await legacyContext.close();

  // DEV UI has no way to open company data.
  assert.equal(await dev.locator("text=/OPEN COMPANY|OPEN YARDHUB/i").count(), 0);

  assert.deepEqual(external, [], "External requests: " + external.join(", "));
  assert.deepEqual(unhandled, [], "Unhandled GitHub API calls: " + unhandled.join(" | "));
  assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
  console.log("PASS: YARDHUB multi-company e2e — DEV setup gate, DEV login, create companies (empty, nothing copied), disable/enable, company login, custom first OWNER, company-only saves, R&M in same tab, no plaintext tokens, logout clears company, second company isolated, no external requests");
} finally {
  await browser.close(); server.close();
}
