// End-to-end Chromium test of the published YARDHUB site (dist/) against an
// in-memory fake of the GitHub REST/Git Data API. No real GitHub account, token or
// data repository is used, and no request may leave for any other host.
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { createHash } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const root = path.resolve("dist");
const OWNER = "aka30art", REPO = "YARDHUB-APP-DATA", TOKEN = "test-token";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml" };
await mkdir("artifacts", { recursive: true });

function createFakeGitHub() {
  let counter = 0, rejectRefUpdates = false;
  const blobs = new Map(), trees = new Map(), commits = new Map(), refs = new Map();
  const blobSha = buf => createHash("sha1").update(Buffer.concat([Buffer.from("blob " + buf.length + "\0"), buf])).digest("hex");
  const readme = Buffer.from("# YARDHUB data\n");
  const readmeSha = blobSha(readme); blobs.set(readmeSha, readme.toString("base64"));
  trees.set("tree-0", new Map([["README.md", readmeSha]]));
  commits.set("commit-0", { tree: "tree-0", parents: [] });
  refs.set("heads/main", "commit-0");
  const json = (status, body) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  const fileTree = sha => trees.get(sha) || new Map();
  function handle(method, url, body, headers) {
    const u = new URL(url);
    if (headers.authorization !== "Bearer " + TOKEN) return json(401, { message: "Bad credentials" });
    const prefix = "/repos/" + OWNER + "/" + REPO;
    if (!u.pathname.startsWith(prefix)) return json(404, { message: "Not Found" });
    const p = u.pathname.slice(prefix.length);
    if (method === "GET" && p === "") return json(200, { full_name: OWNER + "/" + REPO, private: true, archived: false, default_branch: "main", permissions: { admin: false, push: true, pull: true } });
    let m;
    if ((m = p.match(/^\/git\/(?:ref|refs)\/(heads\/.+)$/)) && method === "GET") {
      const sha = refs.get(decodeURIComponent(m[1]));
      return sha ? json(200, { ref: "refs/" + m[1], object: { sha, type: "commit" } }) : json(404, { message: "Not Found" });
    }
    if ((m = p.match(/^\/git\/refs\/(heads\/.+)$/)) && method === "PATCH") {
      const name = decodeURIComponent(m[1]), current = refs.get(name), next = commits.get(body.sha);
      if (rejectRefUpdates || !next || next.parents[0] !== current) return json(422, { message: "Update is not a fast forward" });
      refs.set(name, body.sha); return json(200, { ref: "refs/" + name, object: { sha: body.sha } });
    }
    if (p === "/git/refs" && method === "POST") {
      const name = body.ref.replace(/^refs\//, "");
      if (refs.has(name)) return json(422, { message: "Reference already exists" });
      refs.set(name, body.sha); return json(201, { ref: body.ref, object: { sha: body.sha } });
    }
    if ((m = p.match(/^\/git\/commits\/(.+)$/)) && method === "GET") {
      const c = commits.get(m[1]); return c ? json(200, { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map(sha => ({ sha })) }) : json(404, { message: "Not Found" });
    }
    if ((m = p.match(/^\/git\/trees\/(.+)$/)) && method === "GET") {
      const sha = decodeURIComponent(m[1]); if (!trees.has(sha)) return json(404, { message: "Not Found" });
      return json(200, { sha, truncated: false, tree: [...fileTree(sha)].map(([path, s]) => ({ path, type: "blob", mode: "100644", sha: s, size: Buffer.from(blobs.get(s), "base64").length })) });
    }
    if ((m = p.match(/^\/git\/blobs\/(.+)$/)) && method === "GET") {
      const v = blobs.get(m[1]); return v === undefined ? json(404, { message: "Not Found" }) : json(200, { sha: m[1], encoding: "base64", content: v, size: Buffer.from(v, "base64").length });
    }
    if (p === "/git/blobs" && method === "POST") {
      const buf = body.encoding === "base64" ? Buffer.from(body.content, "base64") : Buffer.from(body.content, "utf8");
      const sha = blobSha(buf); blobs.set(sha, buf.toString("base64")); return json(201, { sha });
    }
    if (p === "/git/trees" && method === "POST") {
      const next = new Map(body.base_tree ? fileTree(body.base_tree) : []);
      for (const e of body.tree) {
        if (e.sha === null) { next.delete(e.path); continue; }
        let sha = e.sha;
        if (sha === undefined && e.content !== undefined) { const buf = Buffer.from(e.content, "utf8"); sha = blobSha(buf); blobs.set(sha, buf.toString("base64")); }
        next.set(e.path, sha);
      }
      const sha = "tree-" + (++counter); trees.set(sha, next); return json(201, { sha });
    }
    if (p === "/git/commits" && method === "POST") {
      const sha = "commit-" + (++counter); commits.set(sha, { tree: body.tree, parents: body.parents || [] }); return json(201, { sha });
    }
    if ((m = p.match(/^\/contents\/(.+)$/)) && method === "GET") {
      const ref = u.searchParams.get("ref") || "heads/main";
      const commitSha = commits.has(ref) ? ref : refs.get(ref.startsWith("heads/") ? ref : "heads/" + ref);
      const tree = commitSha && fileTree(commits.get(commitSha).tree), file = decodeURIComponent(m[1]), sha = tree?.get(file);
      return sha ? json(200, { type: "file", path: file, sha, encoding: "base64", content: blobs.get(sha) }) : json(404, { message: "Not Found" });
    }
    return json(404, { message: "Unhandled fake endpoint " + method + " " + p });
  }
  function readFileAtHead(file) {
    const tree = fileTree(commits.get(refs.get("heads/main")).tree), sha = tree.get(file);
    return sha ? Buffer.from(blobs.get(sha), "base64").toString("utf8") : null;
  }
  function listFiles() { return [...fileTree(commits.get(refs.get("heads/main")).tree).keys()]; }
  return { handle, readFileAtHead, listFiles, setRejectRefUpdates(v) { rejectRefUpdates = v; } };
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
const external = [], errors = [], unhandled = [], consoleLog = [];
const github = createFakeGitHub();

async function newPage(viewport) {
  const page = await browser.newPage({ viewport });
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => { if (r.status() === 404) consoleLog.push("404 " + r.url()); });
  page.on("console", m => { if (["error", "warning"].includes(m.type())) consoleLog.push(m.type() + ": " + m.text()); });
  page.on("request", r => { const h = new URL(r.url()).host; if (!["127.0.0.1:" + server.address().port, "api.github.com", "github-native.invalid"].includes(h) && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) external.push(r.url()); });
  await page.route("https://api.github.com/**", async route => {
    const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
    const result = github.handle(req.method(), req.url(), body, await req.allHeaders());
    if (result.status === 404 && /Unhandled/.test(result.body)) unhandled.push(result.body);
    await route.fulfill(result);
  });
  return page;
}
const bankRow = () => JSON.parse(github.readFileAtHead("database/yardhub-primary/tables/downtime_central_bank.json") || "null")?.rows;

try {
  // 1. Data left by the other apps on the same github.io origin must be ignored.
  const page = await newPage({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("yardhub:github-data-connection:v1", JSON.stringify({ owner: "aka30art", repo: "YARDHUB-DATA", token: "leaked", branch: "main", writeAccessVerified: true }));
    localStorage.setItem("downtimeTrackerV1", JSON.stringify({ weeks: {}, areas: ["LEGACY AREA"], reasons: ["LEGACY REASON"], archive: [] }));
    sessionStorage.setItem("downtime.central.session.v1", JSON.stringify({ token: "legacy", user: { username: "LEGACY" } }));
  });
  await page.goto(base + "/index.html", { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Connect WS PILOT to GitHub" }).waitFor();
  assert.equal(await page.locator("#yardhub-github-connect-overlay").isVisible(), true, "A saved DowntimeUI connection must not auto-connect YARDHUB.");
  assert.equal(await page.locator('[name="repo"]').inputValue(), "", "No data repository is pre-filled.");
  const card = await page.locator(".yardhub-github-connect-card").evaluate(el => { const s = getComputedStyle(el); return { borderTop: s.borderTopColor, radius: s.borderTopLeftRadius }; });
  assert.equal(card.borderTop, "rgb(255, 196, 0)"); assert.equal(card.radius, "14px");
  await page.screenshot({ path: "artifacts/yardhub-connect-desktop.png" });

  // 2. YARDHUB-DATA (DowntimeUI's data) is refused.
  await page.fill('[name="repo"]', "YARDHUB-DATA"); await page.fill('[name="token"]', TOKEN);
  await page.click('#yardhub-github-connect-form button[type="submit"]');
  await page.locator("[data-yardhub-github-status][data-state=error]").waitFor();
  assert.match(await page.locator("[data-yardhub-github-status]").textContent(), /YARDHUB-DATA belongs to the DowntimeUI preview/);

  // 3. Connect a new empty private repository; schema is initialised empty.
  await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
  await page.click('#yardhub-github-connect-form button[type="submit"]');
  await page.locator("#yardhub-github-connect-overlay").waitFor({ state: "hidden", timeout: 30000 });
  await page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 30000 });
  const bank0 = bankRow();
  assert.ok(Array.isArray(bank0), "central bank table committed");
  assert.deepEqual(bank0[0].payload.users, []); assert.deepEqual(bank0[0].payload.staff, { roster: [], profiles: {} }); assert.deepEqual(bank0[0].payload.appData, {});
  const tableFiles = github.listFiles().filter(f => f.includes("/tables/"));
  assert.equal(tableFiles.length, 39, "39 empty tables");

  // 4. First DEV owner, then sign in.
  await page.click("#firstDevBootstrapPanel summary");
  await page.fill("#devBootstrapPin", "2468"); await page.fill("#devBootstrapPinConfirm", "2468");
  await page.click("#initialiseDevBtn");
  await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
  await page.selectOption("#centralUsername", "DEV");
  for (const digit of "2468") await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
  await page.click("#unlockBtn");
  await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
  const hubTileTitles = async target => target.$$eval(".yard-grid .yard-tile", tiles => tiles.filter(tile => !tile.hidden && getComputedStyle(tile).display !== "none").map(tile => tile.querySelector("strong")?.textContent.trim()));
  assert.deepEqual(await hubTileTitles(page), ["GATELOG", "DOWNTIME", "DAILY", "R&M", "STAFF MANAGEMENT"], "hub launcher tile order after sign-in");
  await page.screenshot({ path: "artifacts/yardhub-launcher-desktop.png" });

  // 5. DOWNTIME starts empty (no legacy/seed presets) and an area save is confirmed by GitHub.
  await page.click("#launchDowntimeBtn");
  await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 });
  await page.screenshot({ path: "artifacts/yardhub-downtime-home.png" });
  await page.click("details.nav-menu > summary");
  await page.locator('[data-view="settings"]').first().click();
  await page.locator('[data-settings-open="areas"]').click();
  await page.locator("#newAreaPreset").waitFor({ state: "visible" });
  assert.equal(await page.locator("[data-area-preset]").count(), 0, "No seeded or legacy areas.");
  await page.fill("#newAreaPreset", "QA Area");
  await page.click("#addAreaPresetBtn");
  try { await page.waitForFunction(() => /Added area QA Area/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 }); }
  catch (error) { await page.screenshot({ path: "artifacts/debug-area.png" }); console.log("MSG", await page.locator("#areaPresetAdminMsg").textContent(), "| CLOUD", await page.locator("#cloudStatus").textContent()); throw error; }
  assert.deepEqual(bankRow()[0].payload.appData.areas, ["QA Area"], "Area committed to the data repository.");

  // 6. A rejected GitHub write is reported and rolled back, never shown as saved.
  github.setRejectRefUpdates(true);
  await page.fill("#newAreaPreset", "Rejected Area");
  await page.click("#addAreaPresetBtn");
  await page.waitForFunction(() => /NOT SAVED TO GITHUB/.test(document.getElementById("areaPresetAdminMsg")?.textContent || ""), null, { timeout: 30000 });
  assert.equal(await page.locator('[data-area-preset="Rejected Area"]').count(), 0, "Rejected area rolled back in the UI.");
  assert.deepEqual(bankRow()[0].payload.appData.areas, ["QA Area"]);
  github.setRejectRefUpdates(false);
  await page.screenshot({ path: "artifacts/yardhub-downtime-settings.png" });
  // After a failed write the app requires REFRESH DATA before further saves (original behaviour).
  page.once("dialog", dialog => dialog.accept());
  await page.evaluate(() => window.refreshYardHubSharedData());

  // 6b. Reasons, daily tasks and the shift schedule also wait for the confirmed GitHub commit.
  const openSettings = async section => {
    const back = page.locator("[data-settings-back]:visible, .settings-back:visible");
    if (await back.count()) await back.first().click();
    const card = page.locator('[data-settings-open="' + section + '"]');
    if (!(await card.isVisible())) {
      const ret = page.locator("#returnMainMenu:visible"); if (await ret.count()) await ret.click();
      await page.evaluate(() => { const d = document.querySelector("details.nav-menu"); if (d) d.open = true; });
      await page.locator('[data-view="settings"]').first().click();
    }
    await card.click();
  };
  const waitMsg = async (id, re) => {
    try { await page.waitForFunction(([id, src]) => new RegExp(src).test(document.getElementById(id)?.textContent || ""), [id, re.source], { timeout: 30000 }); }
    catch (error) { console.log("MSG", id, await page.locator("#" + id).textContent(), "| CLOUD", await page.locator("#cloudStatus").textContent()); throw error; }
  };
  await openSettings("reasons");
  // Reason presets: one tile per part / area, each with its own (initially empty) page of reasons.
  await page.click('[data-reason-area-tile="QA Area"]');
  await page.fill("#newAreaReason", "QA Reason"); await page.click("#addAreaReasonBtn");
  await waitMsg("areaReasonMsg", /Added QA Reason/);
  assert.deepEqual(bankRow()[0].payload.appData.areaReasons, { "QA Area": ["QA Reason"] });
  assert.deepEqual(bankRow()[0].payload.appData.reasons ?? [], [], "nothing is copied into the old flat reason list");
  await openSettings("dailyTasks");
  await page.fill("#dailyTaskPresetInput", "QA Task"); await page.click("#addDailyTaskPresetBtn");
  await waitMsg("dailyTaskPresetMsg", /Added QA Task/);
  assert.deepEqual(bankRow()[0].payload.appData.dailyTaskPresets, ["QA Task"]);
  await openSettings("schedule");
  await page.click("#saveShiftSchedule");
  await waitMsg("shiftScheduleStatus", /Schedule saved centrally/);
  assert.equal(typeof bankRow()[0].payload.appData.shiftSchedule.Monday, "object");
  // 6c. Other modules open from the launcher on an empty installation.
  const toHub = async () => { await page.goto(base + "/index.html", { waitUntil: "networkidle" }); await signInAgainIfAsked(page); await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 }); assert.deepEqual(await hubTileTitles(page), ["GATELOG", "DOWNTIME", "DAILY", "R&M", "STAFF MANAGEMENT"], "hub launcher tile order when returning to the hub"); };
  await toHub();
  await page.screenshot({ path: "artifacts/yardhub-launcher-after-setup.png" });
  for (const [id, shot] of [["#launchGatelogBtn", "gatelog"], ["#launchStaffManagementBtn", "staff-management"]]) {
    const tile = page.locator(id);
    await tile.waitFor({ state: "visible", timeout: 15000 });
    assert.equal(await tile.isEnabled(), true, id + " enabled for DEV");
    await tile.click();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: "artifacts/yardhub-" + shot + ".png" });
    const body = await page.locator("body").innerText();
    assert.doesNotMatch(body, /Unsupported (WS PILOT|YARD HUB) permission schema/i, shot + " loads the permission schema");
    if (shot === "gatelog") assert.equal((await page.locator("#gatelogSessionUser").innerText()).trim(), "DEV", "GATELOG shows the signed-in user");
    await toHub();
  }
  // R&M opens in the page, without navigating, and shares the hub's GitHub connection and session.
  const rm = await openRmInPage(page);
  await page.waitForTimeout(2500);
  assert.equal(await page.locator("#yardhub-github-connect-overlay").isVisible(), false, "R&M reuses the saved connection");
  assert.equal(await rm.locator("#yardhub-github-connect-overlay").isVisible().catch(() => false), false, "R&M in-page does not ask to connect again");
  await page.screenshot({ path: "artifacts/yardhub-repair-maintenance.png" });
  assert.equal(await rm.locator("#accessDenied").evaluate(el => el.classList.contains("show")), false, "R&M session verification succeeds");
  await rm.locator("#machineGrid .machine-card").first().waitFor({ state: "visible", timeout: 15000 });
  await page.close();

  // 7. Mobile connect screen does not overflow.
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(base + "/repair-maintenance.html", { waitUntil: "networkidle" });
  await mobile.getByRole("heading", { name: "Connect WS PILOT to GitHub" }).waitFor();
  const layout = await mobile.evaluate(() => ({ vw: innerWidth, sw: document.documentElement.scrollWidth }));
  assert.ok(layout.sw <= layout.vw + 1, "mobile overflow " + JSON.stringify(layout));
  await mobile.screenshot({ path: "artifacts/yardhub-connect-mobile.png", fullPage: true });
  await mobile.close();

  assert.deepEqual(external, [], "External requests: " + external.join(", "));
  assert.deepEqual(unhandled, [], "Unhandled GitHub API calls: " + unhandled.join(" | "));
  assert.deepEqual(errors, [], "Page errors: " + errors.join(" | "));
  console.log("PASS: YARDHUB e2e — storage isolation, YARDHUB-DATA refused, empty schema init, DEV bootstrap + sign-in, empty DOWNTIME presets, confirmed area save, rejected save rolled back, mobile connect layout, no external requests");
} finally {
  if (process.env.E2E_DEBUG) console.log(consoleLog.join("\n"));
  await browser.close(); server.close();
}
