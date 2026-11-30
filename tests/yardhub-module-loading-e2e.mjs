// Module loading screen regression (in-memory fake GitHub, no real account, token or data).
// R&M, DOWNTIME and GATELOG open from the WS PILOT hub behind the same "Opening WS PILOT…"
// boot splash as a full app load (#yardhubBootSplash), and the module is only shown once it is
// ready. Every animation frame is sampled from the click until the module is ready, so the test
// fails if any frame shows the company sign-in card, the GitHub connect card, R&M's
// "VERIFYING WS PILOT SESSION…" placeholder, an empty GATELOG workspace or a blank page.
// Covered in both single-company mode and multi-company (platform) mode, where the live R&M
// page used to paint the disabled "Sign in to your company" card ("Opening company · …")
// while the saved company session was confirmed. A genuinely signed-out visit must still reach
// the real sign-in screen after the splash (never a splash that stays up).
// DAILY is reserved ("COMING LATER") and has no module to open; its tile must stay disabled.
// Env: DIST (default dist); MODULE_LOADING_VIDEO_DIR records a video per context (screenshots);
// MODULE_LOADING_REPORT_ONLY=1 prints the frame sequences without failing (before/after capture).
import assert from "node:assert/strict";
import { signInAgainIfAsked, hubOrPin, rmFrame } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve(process.env.DIST || "dist");
const VIDEO = process.env.MODULE_LOADING_VIDEO_DIR ? path.resolve(process.env.MODULE_LOADING_VIDEO_DIR) : null;
const REPORT_ONLY = process.env.MODULE_LOADING_REPORT_ONLY === "1";
const LATENCY = Number(process.env.MODULE_LOADING_LATENCY_MS ?? 60);
const REPO = "YARDHUB-APP-DATA", TOKEN = "module-loading-token", PLATFORM = "YARDHUB-PLATFORM";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const platformConfig = "export const YARDHUB_PLATFORM_CONFIG = Object.freeze(" + JSON.stringify({ enabled: true, owner: "aka30art", repo: PLATFORM, branch: "main", readToken: "read-token" }) + ");\n";
if (VIDEO) await mkdir(VIDEO, { recursive: true });

function serve(platform) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
      if (platform && pathname === "/platform-config.js") { res.writeHead(200, { "Content-Type": mime[".js"], "Cache-Control": "no-store" }); res.end(platformConfig); return; }
      const file = path.resolve(root, "." + pathname);
      if (!file.startsWith(root + path.sep)) throw new Error("outside");
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(body);
    } catch { res.writeHead(404); res.end("Not found"); }
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r(server)));
}

// Runs in every document before any page script: records what is visible on each frame.
const SAMPLER = () => {
  const shown = sel => { const el = document.querySelector(sel); if (!el) return false; if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
  let last = "";
  const sample = () => {
    if (!document.body) return;
    const s = {
      splash: shown("#yardhubBootSplash"),
      company: shown(".yardhub-company-login-form"),
      connect: shown("#yardhub-github-connect-form:not(.yardhub-company-login-form)"),
      overlay: shown("#yardhub-github-connect-overlay"),
      hub: shown("#yardHub .yard-grid"),
      pin: shown("#authGate"),
      downtime: shown(".shell details.nav-menu > summary"),
      gatelogEmpty: shown("#gatelogWorkspace") && !document.querySelector("#gatelogWorkspace .gatelog-screen"),
      gatelog: shown("#gatelogWorkspace .gatelog-screen"),
      rmLoading: shown("#loadingView"),
      rm: shown("#selectorView"),
      rmDenied: shown("#accessDenied"),
      rmWorkspace: shown("#rmWorkspace:not([hidden])")
    };
    const key = JSON.stringify(s);
    if (key === last) return;
    last = key;
    try { window.__wsFrame?.({ page: location.pathname.split("/").pop() || "index.html", ...s }); } catch {}
  };
  const loop = () => { try { sample(); } catch {} requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
};
const label = f => {
  const on = Object.entries(f).filter(([k, v]) => k !== "page" && k !== "t" && v === true).map(([k]) => k);
  return f.page.replace(".html", "") + ":" + (on.length ? on.join("+") : "blank");
};

const failures = [];
const check = (ok, message) => { if (!ok) { failures.push(message); if (!REPORT_ONLY) assert.fail(message); } };
const report = [];

async function newContext(browser, server, gh, name, viewport) {
  const context = await browser.newContext({ viewport, ...(VIDEO ? { recordVideo: { dir: VIDEO, size: viewport } } : {}) });
  await context.addInitScript(() => { window.YARDHUB_GITHUB_AUTO_REFRESH_INTERVAL_MS = 3600000; window.YARDHUB_AUTO_REFRESH_INTERVAL_MS = 3600000; });
  await context.addInitScript(SAMPLER);
  const page = await context.newPage();
  const started = Date.now();
  const frames = [];
  await page.exposeBinding("__wsFrame", (_source, f) => { frames.push({ t: Date.now() - started, ...f }); });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", d => d.accept());
  page.on("request", r => { const h = new URL(r.url()).host; if (!["127.0.0.1:" + server.address().port, "api.github.com", "github-native.invalid"].includes(h) && !/^(data|blob|about):/.test(r.url())) errors.push("external request " + r.url()); });
  await page.route("https://api.github.com/**", async route => {
    const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
    const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
    if (LATENCY) await new Promise(r => setTimeout(r, LATENCY));
    await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
  });
  return { context, page, frames, errors, started, name, video: [] };
}
const base = server => "http://127.0.0.1:" + server.address().port;
const settled = page => page.waitForFunction(() => !document.documentElement.classList.contains("yardhub-booting") && !document.documentElement.classList.contains("yardhub-connect-pending"), null, { timeout: 60000 }).catch(() => {});

async function toHub(ctx, server) {
  await ctx.page.goto(base(server) + "/index.html", { waitUntil: "networkidle" });
  // The user is signed out on every reload (the company is not): sign the same user in again.
  if (ctx.user) await signInAgainIfAsked(ctx.page, { user: ctx.user[0], pin: ctx.user[1], timeout: 60000 });
  await ctx.page.locator("#yardHub .yard-grid").waitFor({ state: "visible", timeout: 60000 });
  await settled(ctx.page);
  await ctx.page.waitForTimeout(700);
}
async function signInPin(page, user, pin, { waitHub = true } = {}) {
  await page.locator("#centralUsername").waitFor({ state: "visible", timeout: 60000 });
  await page.waitForFunction(u => [...document.querySelectorAll("#centralUsername option")].some(o => o.value === u), user, { timeout: 60000 });
  await page.selectOption("#centralUsername", user);
  for (const digit of pin) await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
  await page.click("#unlockBtn");
  if (waitHub) await page.locator("#yardHub .yard-grid").waitFor({ state: "visible", timeout: 60000 });
}

const MODULES = [
  { key: "gatelog", tile: "#launchGatelogBtn", ready: "#gatelogWorkspace .gatelog-screen", final: "index:gatelog" },
  { key: "downtime", tile: "#launchDowntimeBtn", ready: ".shell details.nav-menu > summary", final: "index:downtime" },
  // R&M opens in the page: the hub page shows its workspace and R&M paints inside its frame.
  { key: "rm", tile: "#launchRepairMaintenanceBtn", ready: "#selectorView", final: "repair-maintenance:rm", frame: true, host: "index:rmWorkspace" }
];
// Frames allowed between the click and the ready module: the hub (until the click is handled),
// then the splash only. A blank frame is allowed only while the next document has not parsed
// its <body> yet (no paint: the previous page stays on screen).
async function openFromHub(ctx, server, mode, mod) {
  await toHub(ctx, server);
  if (mod.key === "rm") await ctx.page.waitForFunction(() => document.getElementById("launchRepairMaintenanceBtn")?.disabled === false, null, { timeout: 60000 });
  const from = ctx.frames.length, t0 = Date.now() - ctx.started;
  const url0 = ctx.page.url();
  await ctx.page.click(mod.tile);
  const target = mod.frame ? await rmFrame(ctx.page, 60000) : ctx.page;
  await target.locator(mod.ready).waitFor({ state: "visible", timeout: 60000 });
  if (mod.frame) check(ctx.page.url() === url0, mode + " " + ctx.name + " " + mod.key + ": page navigated (" + ctx.page.url() + ")");
  await settled(ctx.page);
  await ctx.page.waitForTimeout(900);
  const t1 = Date.now() - ctx.started;
  const seq = ctx.frames.slice(from).map(label).filter(x => x !== mod.host);
  const compact = seq.filter((x, i) => x !== seq[i - 1]);
  report.push({ mode, context: ctx.name, module: mod.key, t0, t1, sequence: compact });
  ctx.video.push({ name: mode + "-" + mod.key, t0, t1 });
  const id = mode + " " + ctx.name + " " + mod.key;
  const visible = compact.filter(x => !/:blank$/.test(x));
  const bad = [...compact.filter(x => x === "index:blank"), ...visible.filter(x => !(x === "index:hub" || /:splash$/.test(x) || x === mod.final))];
  check(bad.length === 0, id + ": unexpected screens while opening from the hub: " + bad.join(" → ") + " (sequence " + compact.join(" → ") + ")");
  check(visible.some(x => /:splash$/.test(x)), id + ": the WS PILOT splash was not shown while the module loaded: " + compact.join(" → "));
  check(visible.at(-1) === mod.final, id + ": module did not end on its ready screen: " + compact.join(" → "));
  const lastSplash = visible.lastIndexOf(visible.findLast(x => /:splash$/.test(x)));
  check(visible.slice(lastSplash + 1).every(x => x === mod.final), id + ": after the splash something other than the ready module was shown: " + compact.join(" → "));
  check(!compact.some(x => /company|connect|overlay|rmLoading|gatelogEmpty|pin/.test(x)), id + ": sign-in / placeholder / empty layout painted: " + compact.join(" → "));
  // Same splash as the app boot: same element, logo and copy.
  if (!REPORT_ONLY) {
    const splash = await ctx.page.evaluate(() => { const s = document.getElementById("yardhubBootSplash"); return s && { logo: s.querySelector("img.wspilot-logo-compact")?.getAttribute("src"), text: s.querySelector(".yardhub-boot-splash-text")?.textContent }; });
    assert.deepEqual(splash, { logo: "assets/brand/wspilot-logo-compact.svg", text: "Opening WS PILOT…" }, id + ": splash markup");
  }
}
async function dailyStaysReserved(ctx, server, mode) {
  await toHub(ctx, server);
  const daily = await ctx.page.evaluate(() => { const b = document.querySelector('[data-app="check-sheets"]'); return { disabled: b?.disabled, status: b?.querySelector(".yard-tile-status")?.textContent }; });
  report.push({ mode, context: ctx.name, module: "daily", note: "tile " + JSON.stringify(daily) });
  check(daily.disabled === true && daily.status === "COMING LATER", mode + " " + ctx.name + ": DAILY tile changed " + JSON.stringify(daily));
}
async function finish(ctx) {
  const video = VIDEO ? ctx.page.video() : null;
  await ctx.context.close();
  if (video) { const file = await video.path(); report.push({ context: ctx.name, video: file, segments: ctx.video }); }
  check(ctx.errors.length === 0, ctx.name + ": page errors " + ctx.errors.join(" | "));
}
// A signed-out visit: whatever the splash does, the real sign-in screen appears and stays.
async function signedOut(browser, server, gh, mode, url, expectSelector, name) {
  const ctx = await newContext(browser, server, gh, name, { width: 1440, height: 1000 });
  await ctx.page.goto(base(server) + url, { waitUntil: "domcontentloaded" });
  await ctx.page.locator(expectSelector).waitFor({ state: "visible", timeout: 30000 });
  await settled(ctx.page);
  const state = await ctx.page.evaluate(() => ({ booting: document.documentElement.className, splash: !!document.getElementById("yardhubBootSplash") && getComputedStyle(document.getElementById("yardhubBootSplash")).display !== "none" }));
  report.push({ mode, context: name, url, signedOut: state, sequence: ctx.frames.map(label).filter((x, i, a) => x !== a[i - 1]) });
  check(!/yardhub-booting|yardhub-connect-pending/.test(state.booting) && !state.splash, mode + " " + name + ": splash left over a signed-out sign-in screen " + JSON.stringify(state));
  check(await ctx.page.locator(expectSelector).isVisible(), mode + " " + name + ": sign-in screen not visible");
  await finish(ctx);
}

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  // ------------------------------------------------------------------ single company
  {
    const gh = createFakeGitHubMulti();
    gh.addRepository(REPO);
    gh.addToken(TOKEN, { repos: [REPO], contents: "write" });
    const server = await serve(false);
    try {
      let first = true;
      for (const [name, viewport] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]]) {
        const ctx = await newContext(browser, server, gh, "single-" + name, viewport);
        await ctx.page.goto(base(server) + "/index.html", { waitUntil: "networkidle" });
        await ctx.page.fill('[name="repo"]', REPO); await ctx.page.fill('[name="token"]', TOKEN);
        await ctx.page.click('#yardhub-github-connect-form button[type="submit"]');
        if (first) {
          await ctx.page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 60000 });
          await ctx.page.click("#firstDevBootstrapPanel summary");
          await ctx.page.fill("#devBootstrapPin", "2468"); await ctx.page.fill("#devBootstrapPinConfirm", "2468");
          await ctx.page.click("#initialiseDevBtn");
          await ctx.page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 60000 });
          first = false;
        }
        await signInPin(ctx.page, "DEV", "2468"); ctx.user = ["DEV", "2468"];
        for (const mod of MODULES) await openFromHub(ctx, server, "single", mod);
        await dailyStaysReserved(ctx, server, "single");
        // Reload never restores the last module (GATELOG or R&M): the user signs in again and lands on the hub.
        for (const [tile, ready, inFrame] of [["#launchGatelogBtn", "#gatelogWorkspace .gatelog-screen", false], ["#launchRepairMaintenanceBtn", "#selectorView", true]]) {
          await toHub(ctx, server);
          if (inFrame) await ctx.page.waitForFunction(() => document.getElementById("launchRepairMaintenanceBtn")?.disabled === false, null, { timeout: 60000 });
          await ctx.page.click(tile);
          await (inFrame ? await rmFrame(ctx.page, 60000) : ctx.page).locator(ready).waitFor({ state: "visible", timeout: 60000 });
          await ctx.page.reload({ waitUntil: "networkidle" }); await settled(ctx.page);
          check(await hubOrPin(ctx.page, 60000) === "pin", "single " + name + ": reload kept the user signed in");
          await signInPin(ctx.page, "DEV", "2468"); await settled(ctx.page); await ctx.page.waitForTimeout(500);
          check(await ctx.page.locator("#yardHub .yard-grid").isVisible(), "single " + name + ": reload did not land on the hub");
          check(!(await ctx.page.locator("#gatelogWorkspace .gatelog-screen").isVisible()) && !(await ctx.page.locator("#rmWorkspace:not([hidden])").count()), "single " + name + ": reload restored the last module");
        }
        await finish(ctx);
      }
      // Signed out: no saved data connection → the GitHub connect card (index and R&M).
      await signedOut(browser, server, gh, "single", "/index.html", "#yardhub-github-connect-form", "single-signed-out-index");
      await signedOut(browser, server, gh, "single", "/repair-maintenance.html", "#yardhub-github-connect-form", "single-signed-out-rm");
      // Connected to the data repository but no USER session: the R&M address returns to the app's
      // sign-in (no connect card), and after sign-in R&M opens in the page.
      {
        const ctx = await newContext(browser, server, gh, "single-no-user-rm", { width: 1440, height: 1000 });
        await ctx.page.goto(base(server) + "/index.html", { waitUntil: "networkidle" });
        await ctx.page.fill('[name="repo"]', REPO); await ctx.page.fill('[name="token"]', TOKEN);
        await ctx.page.click('#yardhub-github-connect-form button[type="submit"]');
        await ctx.page.locator("#authGate").waitFor({ state: "visible", timeout: 60000 });
        const from = ctx.frames.length;
        await ctx.page.goto(base(server) + "/repair-maintenance.html", { waitUntil: "networkidle" });
        await ctx.page.waitForURL(/index\.html/, { timeout: 60000 });
        await ctx.page.locator("#authGate").waitFor({ state: "visible", timeout: 60000 });
        await settled(ctx.page);
        const seq = ctx.frames.slice(from).map(label).filter((x, i, a) => x !== a[i - 1]);
        report.push({ mode: "single", context: ctx.name, sequence: seq });
        check(!seq.some(x => /connect|company|overlay/.test(x)), "single no-user R&M: connect card flashed " + seq.join(" → "));
        await signInPin(ctx.page, "DEV", "2468", { waitHub: false }); // the hub shows, then R&M opens over it
        const rm = await rmFrame(ctx.page, 60000);
        await rm.locator("#selectorView").waitFor({ state: "visible", timeout: 60000 });
        check(/index\.html$/.test(new URL(ctx.page.url()).pathname) && !new URL(ctx.page.url()).hash, "single no-user R&M: R&M address opens R&M in the page after sign-in (" + ctx.page.url() + ")");
        await finish(ctx);
      }
    } finally { server.close(); }
  }

  // ------------------------------------------------------------------ multi-company (platform)
  {
    const gh = createFakeGitHubMulti();
    gh.addRepository(PLATFORM);
    gh.addToken("read-token", { repos: [PLATFORM], contents: "read" });
    gh.addToken("registry-token", { repos: [PLATFORM], contents: "write" });
    gh.addToken("creator-token", { repos: "all", contents: "none", creation: true });
    const server = await serve(true);
    try {
      const devContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const dev = await devContext.newPage();
      await dev.route("https://api.github.com/**", async route => {
        const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
        const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
        await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
      });
      await dev.goto(base(server) + "/platform-admin.html", { waitUntil: "networkidle" });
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
      await dev.fill('#createForm [name="name"]', "LOTEST");
      await dev.fill('#createForm [name="username"]', "lotest");
      await dev.fill('#createForm [name="password"]', "lotest-company-password");
      await dev.fill('#createForm [name="passwordConfirm"]', "lotest-company-password");
      await dev.click("#createRepoBtn");
      await dev.waitForFunction(() => /Created private repository/.test(document.getElementById("createMessage").textContent) || document.getElementById("createMessage").dataset.state === "error", null, { timeout: 60000 });
      const repo = (await dev.locator("#createMessage").textContent()).match(/aka30art\/(YARDHUB-C-[A-Z0-9-]+)/)?.[1];
      assert.ok(repo, "company repository created");
      gh.addToken("pat-lotest", { repos: [repo], contents: "write" });
      await dev.fill('#createForm [name="companyToken"]', "pat-lotest");
      await dev.click("#registerBtn");
      await dev.waitForFunction(() => /is ready/.test(document.getElementById("createMessage").textContent), null, { timeout: 90000 });
      await devContext.close();

      let first = true;
      for (const [name, viewport] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]]) {
        const ctx = await newContext(browser, server, gh, "company-" + name, viewport);
        await ctx.page.goto(base(server) + "/index.html", { waitUntil: "networkidle" });
        await ctx.page.locator(".yardhub-company-login-form").waitFor({ state: "visible", timeout: 30000 });
        await ctx.page.fill('[name="companyUsername"]', "lotest"); await ctx.page.fill('[name="companyPassword"]', "lotest-company-password");
        await ctx.page.click('.yardhub-company-login-form button[type="submit"]');
        if (first) {
          await ctx.page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 90000 });
          await ctx.page.click("#firstDevBootstrapPanel summary");
          await ctx.page.fill("#firstOwnerUsername", "ANNA");
          await ctx.page.fill("#devBootstrapPin", "1357"); await ctx.page.fill("#devBootstrapPinConfirm", "1357");
          await ctx.page.click("#initialiseDevBtn");
          await ctx.page.waitForFunction(() => /First OWNER ANNA created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 60000 });
          first = false;
        }
        await signInPin(ctx.page, "ANNA", "1357"); ctx.user = ["ANNA", "1357"];
        for (const mod of MODULES) await openFromHub(ctx, server, "company", mod);
        await dailyStaysReserved(ctx, server, "company");
        await finish(ctx);
      }
      // Signed out of the company: R&M sends the browser to the company sign-in on the hub page.
      await signedOut(browser, server, gh, "company", "/repair-maintenance.html", ".yardhub-company-login-form", "company-signed-out-rm");
      await signedOut(browser, server, gh, "company", "/index.html", ".yardhub-company-login-form", "company-signed-out-index");
    } finally { server.close(); }
  }
} finally {
  await browser.close();
  if (VIDEO) await writeFile(path.join(VIDEO, "report.json"), JSON.stringify(report, null, 2));
}
for (const r of report) if (r.sequence) console.log([r.mode, r.context, r.module || r.url || ""].join(" ") + ": " + r.sequence.join(" → "));
if (failures.length) { console.log("\nFAILURES (" + failures.length + "):\n- " + failures.join("\n- ")); if (!REPORT_ONLY) process.exit(1); }
else console.log("YARDHUB module loading splash e2e passed (R&M, DOWNTIME, GATELOG open behind the WS PILOT splash; DAILY reserved; signed-out visits reach sign-in).");
