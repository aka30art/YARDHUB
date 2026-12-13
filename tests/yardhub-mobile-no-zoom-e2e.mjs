// Pinch zoom is allowed (owner decision, 13 December 2026, reversing the November 2026 lock).
// Chromium, in-memory fake GitHub, test user DEV. File/script names keep "mobile-no-zoom" to
// avoid a delete-and-recreate; the checks below assert zoom is ALLOWED.
//  1. Every page served has <meta name="viewport"> with width=device-width, initial-scale=1 and
//     NO maximum-scale and NO user-scalable=no/0 (either would block pinch zoom),
//     and no screen is wider than the phone at 320 and 390px (sign-in, hub, DOWNTIME, GATELOG, R&M, Central Data Bank).
//  2. Every visible input / select / textarea is at least 16px on a phone, so iOS Safari does not zoom on tap.
//  3. The loading screen's yellow block pulses gently side to side (transform only, off for reduced motion).
// Env: DIST (default dist), SHOTS (default ci-screens/mobile-no-zoom), REPORT=1 prints findings without failing.
import assert from "node:assert/strict";
import http from "node:http";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";
import { signInAgainIfAsked, openRmInPage } from "./support/hub-sign-in.mjs";

const root = path.resolve(process.env.DIST || "dist");
const SHOTS = path.resolve(process.env.SHOTS || "ci-screens/mobile-no-zoom");
const REPORT = process.env.REPORT === "1";
await mkdir(SHOTS, { recursive: true });
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

// ---------- 1a. viewport meta on every page
const pages = (await readdir(root)).filter(f => f.endsWith(".html"));
check(pages.includes("index.html") && pages.includes("repair-maintenance.html") && pages.includes("central-bank-admin.html"), "expected pages missing: " + pages.join(", "));
for (const file of pages) {
  const html = await readFile(path.join(root, file), "utf8");
  const metas = [...html.matchAll(/<meta\s+name="viewport"\s+content="([^"]*)"/g)].map(m => m[1]);
  check(metas.length === 1, file + ": expected one viewport meta, found " + metas.length);
  const parts = new Set((metas[0] || "").split(",").map(s => s.trim().replace(/\s+/g, "")));
  for (const need of ["width=device-width", "initial-scale=1"]) check(parts.has(need), file + ": viewport meta lacks " + need + " (" + metas[0] + ")");
  for (const part of parts) check(!part.startsWith("maximum-scale") && part !== "user-scalable=no" && part !== "user-scalable=0", file + ": viewport meta blocks pinch zoom with " + part + " (" + metas[0] + ")");
}

// ---------- browser walk
const REPO = "NO-ZOOM-DATA", TOKEN = "no-zoom-token";
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webp": "image/webp" };
const gh = createFakeGitHubMulti(); gh.addRepository(REPO); gh.addToken(TOKEN, { repos: [REPO], contents: "write" });
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const p = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const file = path.resolve(root, "." + p); if (!file.startsWith(root + path.sep)) throw new Error("outside");
    const body = await readFile(file); res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" }); res.end(body);
  } catch { res.writeHead(404); res.end("Not found"); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const errors = [];

// Width facts: the document is no wider than the screen, and no shown element sticks out past the
// right edge unless a scrolling / clipping box of its own holds it (wide tables scroll inside their card).
const widthFacts = target => target.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const clipped = el => { for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o !== "visible") return true; } return false; };
  const offenders = [];
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.position === "fixed" && r.left >= vw) continue;
    if ((r.right > vw + 1 || r.left < -1) && !clipped(el)) offenders.push((el.id ? "#" + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "")) + " " + Math.round(r.left) + "→" + Math.round(r.right));
  }
  return { vw, innerWidth, scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, offenders: offenders.slice(0, 12), offenderCount: offenders.length };
});
// Every text control's computed font size, shown or not yet shown (iOS zooms on focus below 16px).
const controlFacts = target => target.evaluate(includeHidden => {
  const skip = new Set(["checkbox", "radio", "range", "hidden", "file", "color", "button", "submit", "reset", "image"]);
  const out = [];
  for (const el of document.querySelectorAll("input, select, textarea")) {
    if (el.tagName === "INPUT" && skip.has((el.type || "").toLowerCase())) continue;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    const shown = !(!r.width || !r.height || cs.visibility === "hidden" || cs.display === "none");
    if (!includeHidden && !shown) continue;
    out.push({ id: el.id || el.name || el.className || el.tagName, size: parseFloat(cs.fontSize), shown });
  }
  return out;
}, true);
const findings = {};
async function audit(page, target, name, { widths = [320, 360, 375, 390, 414], controls = true } = {}) {
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: w === 320 ? 640 : 844 }); await page.waitForTimeout(350);
    const f = await widthFacts(target);
    findings[name + "@" + w] = f;
    check(f.scrollWidth <= f.innerWidth && f.bodyScrollWidth <= f.innerWidth, name + " @" + w + ": page wider than the screen (" + f.scrollWidth + "/" + f.bodyScrollWidth + " > " + f.innerWidth + ")");
    check(f.offenderCount === 0, name + " @" + w + ": " + f.offenderCount + " element(s) past the screen edge: " + f.offenders.join(", "));
    if (controls) {
      const c = await controlFacts(target);
      findings[name + ":controls@" + w] = c;
      const small = c.filter(x => x.size < 16);
      check(small.length === 0, name + " @" + w + ": controls below 16px: " + small.map(x => x.id + "=" + x.size + (x.shown ? "" : " (hidden)")).join(", "));
    }
  }
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(250);
}
async function loaderFacts(page) {
  return page.evaluate(() => {
    const el = document.querySelector("#yardhubBootSplash .yardhub-github-connect-divider i");
    const anims = el ? el.getAnimations() : [];
    return { shown: !!el && el.getBoundingClientRect().width > 0, running: anims.filter(a => a.playState === "running").map(a => a.animationName || a.id), origin: el && getComputedStyle(el).transformOrigin, splash: getComputedStyle(document.getElementById("yardhubBootSplash")).display };
  });
}

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.route(/^https?:\/\/.*/, async route => {
    const url = route.request().url(), host = new URL(url).host;
    if (host === new URL(base).host || host === "github-native.invalid") return route.continue();
    if (host === "api.github.com") {
      const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
      const result = gh.handle(req.method(), url, body, await req.allHeaders());
      return route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
    }
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept());
  await page.goto(base + "/index.html", { waitUntil: "networkidle" });
  await audit(page, page, "connect");
  await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
  await page.click('#yardhub-github-connect-form button[type="submit"]');
  await page.locator("#firstDevBootstrapPanel").waitFor({ state: "visible", timeout: 30000 });
  await page.click("#firstDevBootstrapPanel summary");
  await page.fill("#devBootstrapPin", "2468"); await page.fill("#devBootstrapPinConfirm", "2468");
  await page.click("#initialiseDevBtn");
  await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => [...document.querySelectorAll("#centralUsername option")].some(o => o.value === "DEV"), null, { timeout: 60000 });
  await page.waitForTimeout(600);
  await audit(page, page, "sign-in");
  await page.screenshot({ path: path.join(SHOTS, "sign-in-390.png") });
  // Loading screen: hold the splash the way opening a module does.
  await page.evaluate(() => window.YARDHUB_BOOT_HOLD("test"));
  await page.waitForTimeout(500);
  const loader = await loaderFacts(page);
  findings.loader = loader;
  check(loader.shown && loader.splash !== "none", "loading screen block not shown");
  check(loader.running.length > 0, "loading screen block has no running animation");
  await page.screenshot({ path: path.join(SHOTS, "loader-390.png") });
  await audit(page, page, "loader", { controls: false });
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.waitForTimeout(200);
  const still = await loaderFacts(page);
  check(still.running.length === 0, "loading screen block still moves with reduced motion");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => window.YARDHUB_BOOT_REVEAL("test"));
  await signInAgainIfAsked(page);
  await page.waitForTimeout(800);
  await audit(page, page, "hub");
  // DOWNTIME day screen and the entry form (manual area / reason boxes).
  await page.click("#launchDowntimeBtn"); await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(1200);
  await audit(page, page, "downtime");
  await page.click("#addEntry"); await page.locator("#entryModal.show").waitFor({ state: "visible" }); await page.waitForTimeout(300);
  await audit(page, page, "downtime-entry");
  await page.click("#cancelEntry"); await page.waitForTimeout(300);
  await page.click("#backToYardHub").catch(() => {}); await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 }).catch(() => {});
  // GATELOG
  await page.goto(base + "/index.html", { waitUntil: "networkidle" }); await signInAgainIfAsked(page);
  await page.click("#launchGatelogBtn"); await page.locator("#gatelogWorkspace .gatelog-screen").waitFor({ state: "visible", timeout: 30000 }); await page.waitForTimeout(800);
  await audit(page, page, "gatelog");
  await page.click("#gatelogMainMenu > summary"); await page.waitForTimeout(300);
  await audit(page, page, "gatelog-menu-open", { controls: false });
  await page.click("#gatelogMainMenu > summary");
  // R&M in the page (frame), including its own document width.
  await page.goto(base + "/index.html", { waitUntil: "networkidle" }); await signInAgainIfAsked(page);
  await page.waitForFunction(() => document.getElementById("launchRepairMaintenanceBtn")?.disabled === false, null, { timeout: 60000 });
  const rm = await openRmInPage(page, 60000); await page.waitForTimeout(800);
  await audit(page, page, "rm-host", { controls: false });
  await audit(page, rm, "rm");
  const rmMeta = await rm.evaluate(() => document.querySelector('meta[name="viewport"]')?.content || "");
  check(!/maximum-scale|user-scalable=(no|0)/.test(rmMeta), "R&M embedded document viewport meta blocks pinch zoom: " + rmMeta);
  // Central Data Bank
  await page.goto(base + "/central-bank-admin.html", { waitUntil: "networkidle" }); await page.waitForTimeout(2000);
  await audit(page, page, "central-data-bank");
  check(errors.length === 0, "page errors: " + errors.join(" | "));
  await context.close();

  // Desktop looks the same: controls keep their own sizes at 1440 (no 16px floor there).
  const desk = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await desk.route(/^https?:\/\/.*/, route => { const host = new URL(route.request().url()).host; return host === new URL(base).host ? route.continue() : route.abort(); });
  const dp = await desk.newPage();
  await dp.goto(base + "/index.html", { waitUntil: "networkidle" });
  findings.desktopConnect = await controlFacts(dp);
  const desktopSizes = findings.desktopConnect.filter(x => x.shown).map(x => x.size);
  check(desktopSizes.length === 4 && desktopSizes.every(x => x === 15), "desktop connect form keeps its 15px text: " + desktopSizes.join(","));
  await desk.close();
} finally {
  await browser.close(); server.close();
}
if (REPORT) console.log(JSON.stringify(findings, null, 1));
if (failures.length && !REPORT) { console.log("Mobile zoom-allowed findings:\n - " + failures.join("\n - ")); assert.fail(failures.length + " check(s) failed"); }
if (failures.length) console.log("FAILURES:\n - " + failures.join("\n - "));
else console.log("Mobile zoom-allowed: all checks passed. Screenshots in " + SHOTS);
