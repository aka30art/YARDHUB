// WS PILOT branding in the module headers (GATELOG, DOWNTIME, R&M), the hub and the login screen.
// The small wordmark in each module header is the product name: WS PILOT, no ®.
// The module heroes (/GATELOG, /DOWNTIME, /R&M) keep their module names.
// Uses an in-memory fake GitHub. No real token, repository or live data.
//
// Env: DIST (default dist), SHOTS (default ci-screens/brand-headers),
//      RECORD_ONLY=1 to take screenshots without failing (used for "before" shots).
import assert from "node:assert/strict";
import { signInAgainIfAsked, openRmInPage, rmFrame, frameView } from "./support/hub-sign-in.mjs";
import http from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";

const root = path.resolve(process.env.DIST || "dist");
const SHOTS = process.env.SHOTS || "ci-screens/brand-headers";
const RECORD_ONLY = process.env.RECORD_ONLY === "1";
await mkdir(SHOTS, { recursive: true });
const REPO = "WSPILOT-BRAND-DATA", TOKEN = "brand-test-token";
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
const failures = [], report = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const VIEWPORTS = [["phone", { width: 390, height: 844 }], ["desktop", { width: 1440, height: 1000 }]];
const OLD_BRAND = /DOWNTIME\s*®|YARD\s*HUB|YARDHUB/i;

async function headerFacts(page, headerSelector, markSelector, heroSelector = headerSelector) {
  return page.evaluate(([h, m, t]) => {
    const header = document.querySelector(h), mark = document.querySelector(m), hero = document.querySelector(t);
    const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.display !== "none" && s.visibility !== "hidden"; };
    const rule = mark?.parentElement?.querySelector(".gatelog-brand-rule, .mark-rule, .downtime-brand-rule");
    return {
      headerVisible: visible(header),
      headerText: (header?.innerText || "").replace(/\s+/g, " ").trim(),
      heroText: (hero?.textContent || "").replace(/\s+/g, " ").trim(),
      markText: (mark?.textContent || "").replace(/\s+/g, " ").trim(),
      markHasSup: Boolean(mark?.querySelector("sup")),
      markRight: mark ? Math.round(mark.getBoundingClientRect().right) : null,
      ruleVisible: visible(rule),
      bodyText: document.body.innerText,
      title: document.title,
      scrollX: document.documentElement.scrollWidth > innerWidth + 1
    };
  }, [headerSelector, markSelector, heroSelector]);
}

async function shoot(page, id, headerSelector) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(250);
  const header = page.locator(headerSelector).first();
  if (await header.isVisible().catch(() => false)) await header.screenshot({ path: path.join(SHOTS, id + "-header.png") });
  await page.screenshot({ path: path.join(SHOTS, id + "-page.png") });
}

try {
  for (const [label, viewport] of VIEWPORTS) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: label === "phone" ? 2 : 1 });
    const page = await context.newPage();
    await page.route("https://api.github.com/**", async route => {
      const req = route.request(); let body = null; try { body = req.postDataJSON(); } catch {}
      const result = gh.handle(req.method(), req.url(), body, await req.allHeaders());
      await route.fulfill({ status: result.status, contentType: result.contentType, body: result.body, headers: result.headers });
    });
    page.on("dialog", d => d.dismiss());
    await page.goto(base + "/index.html", { waitUntil: "networkidle" });
    await page.locator("#yardhub-github-connect-overlay").waitFor({ state: "visible", timeout: 30000 });
    await page.fill('[name="repo"]', REPO); await page.fill('[name="token"]', TOKEN);
    await page.click('#yardhub-github-connect-form button[type="submit"]');
    await page.locator("#authGate .authbox").waitFor({ state: "visible", timeout: 30000 });
    // Login screen heading: product name, not the old DOWNTIME brand.
    const loginHeading = ((await page.locator("#authGate .authbox h2").first().textContent()) || "").trim();
    report.push({ label, loginHeading });
    check(loginHeading === "WS PILOT · SIGN IN", label + ": login heading is the product name (got " + loginHeading + ")");
    await shoot(page, "login-" + label, "#authGate .authbox");
    if (await page.locator("#firstDevBootstrapPanel").isVisible().catch(() => false)) {
      await page.click("#firstDevBootstrapPanel summary");
      await page.fill("#devBootstrapPin", "2468"); await page.fill("#devBootstrapPinConfirm", "2468");
      await page.click("#initialiseDevBtn");
      await page.waitForFunction(() => /DEV owner created/.test(document.getElementById("authMsg")?.textContent || ""), null, { timeout: 30000 });
    }
    await page.selectOption("#centralUsername", "DEV");
    for (const digit of "2468") await page.click('[data-pinpad="teamPin"] [data-key="' + digit + '"]');
    await page.click("#unlockBtn");
    await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
    await page.waitForTimeout(600);
    const toHub = async () => {
      await page.goto(base + "/index.html", { waitUntil: "networkidle" });
      await signInAgainIfAsked(page);
      await page.locator("#yardHub").waitFor({ state: "visible", timeout: 30000 });
      await page.waitForTimeout(400);
    };

    // Hub.
    const hub = await headerFacts(page, "#yardHub .yard-hero", "#yardHub .yard-hero");
    check(!OLD_BRAND.test(hub.bodyText), label + ": hub shows an old product name");
    check(hub.title === "WS PILOT", label + ": hub document title is WS PILOT (got " + hub.title + ")");
    await shoot(page, "hub-" + label, "#yardHub .yard-hero");

    const modules = [
      { key: "gatelog", open: async () => { await page.click("#launchGatelogBtn"); await page.locator(".gatelog-hero").waitFor({ state: "visible", timeout: 30000 }); },
        header: ".gatelog-hero", mark: ".gatelog-brand-name", heroEl: ".gatelog-hero-title", hero: /\/\s*GATELOG/, tag: "CUSTOMER AND SITE ENTRY MANAGEMENT" },
      { key: "downtime", open: async () => { await page.click("#launchDowntimeBtn"); await page.locator("details.nav-menu > summary").waitFor({ state: "visible", timeout: 30000 }); },
        header: ".side.downtime-hero", mark: ".downtime-brand-name", heroEl: ".side .downtime-hero-title", hero: /\/\s*DOWNTIME/, tag: "PLANT DOWNTIME TRACKER" },
      { key: "rm", open: async () => { await page.waitForFunction(() => document.getElementById("launchRepairMaintenanceBtn")?.disabled === false, null, { timeout: 60000 }); const view = frameView(page, await openRmInPage(page)); await view.locator("header.hero .downtime-mark").waitFor({ state: "visible", timeout: 30000 }); return view; },
        header: "header.hero", mark: "header.hero .downtime-mark", heroEl: "header.hero", hero: /\/\s*R\s*&\s*M/, tag: "REPAIRS & MAINTENANCE" }
    ];
    for (const mod of modules) {
      await toHub();
      const view = (await mod.open()) || page; // R&M runs in its own frame in the page
      await page.waitForTimeout(800);
      const facts = await headerFacts(view, mod.header, mod.mark, mod.heroEl);
      report.push({ label, module: mod.key, mark: facts.markText, hero: facts.heroText, sup: facts.markHasSup, rule: facts.ruleVisible, title: facts.title });
      check(facts.headerVisible, label + " " + mod.key + ": header visible");
      check(facts.markText === "WS PILOT", label + " " + mod.key + ": header wordmark is WS PILOT (got " + facts.markText + ")");
      check(!facts.markHasSup, label + " " + mod.key + ": no ® superscript on the wordmark");
      check(facts.ruleVisible, label + " " + mod.key + ": yellow underline rule kept");
      check(mod.hero.test(facts.heroText), label + " " + mod.key + ": module hero name kept (got " + facts.heroText + ")");
      check(facts.heroText.includes(mod.tag), label + " " + mod.key + ": module tagline kept");
      check(!OLD_BRAND.test(facts.headerText), label + " " + mod.key + ": header has no old product name");
      check(!/YARD\s*HUB|YARDHUB|DOWNTIME\s*®/i.test(facts.bodyText), label + " " + mod.key + ": page text has no old product name");
      check(!facts.scrollX, label + " " + mod.key + ": no horizontal page scroll");
      if (mod.key === "downtime") {
        const name = await page.evaluate(() => (document.querySelector(".side.downtime-hero .brand .downtime-visually-hidden")?.textContent || "").trim());
        check(name === "WS PILOT — Worksite Pilot", label + " downtime: product mark accessible name is the product (got " + name + ")");
      }
      await shoot(view, mod.key + "-" + label, mod.header);
    }
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(JSON.stringify(report, null, 1));
if (failures.length) {
  console.log("Brand header findings:\n - " + failures.join("\n - "));
  if (!RECORD_ONLY) assert.fail(failures.length + " brand header check(s) failed");
} else console.log("WS PILOT brand headers: all checks passed. Screenshots in " + SHOTS);
