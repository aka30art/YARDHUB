// Multi-company mode is OFF unless the Pages build receives both platform secrets,
// no secret is committed, and the platform code only talks to api.github.com.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cp, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, relative } from "node:path";

const run = promisify(execFile);
const root = process.cwd();

async function buildWith(env) {
  const dir = await mkdtemp(join(tmpdir(), "yardhub-pages-"));
  await cp(resolve(root, "yardhub/runtime"), join(dir, "yardhub/runtime"), { recursive: true });
  await cp(resolve(root, "src"), join(dir, "src"), { recursive: true });
  await cp(resolve(root, "scripts/build-yardhub-pages-site.mjs"), join(dir, "scripts/build-yardhub-pages-site.mjs"));
  const clean = { PATH: process.env.PATH, HOME: process.env.HOME };
  try {
    const result = await run(process.execPath, ["scripts/build-yardhub-pages-site.mjs"], { cwd: dir, env: { ...clean, ...env } });
    const config = await readFile(join(dir, "dist/platform-config.js"), "utf8");
    return { ok: true, stdout: result.stdout, config };
  } catch (error) {
    return { ok: false, stdout: String(error.stdout || ""), stderr: String(error.stderr || "") };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

test("without platform secrets the published site stays single-company (mode OFF)", async () => {
  const none = await buildWith({});
  assert.equal(none.ok, true);
  assert.match(none.config, /enabled: false/);
  assert.doesNotMatch(none.config, /readToken/);
  const half = await buildWith({ YARDHUB_PLATFORM_REPOSITORY: "aka30art/YARDHUB-PLATFORM" });
  assert.equal(half.ok, true);
  assert.match(half.config, /enabled: false/, "repository alone does not turn platform mode on");
  const committed = await readFile(resolve(root, "yardhub/runtime/platform-config.js"), "utf8");
  assert.match(committed, /Object\.freeze\(\{ enabled: false \}\)/, "committed configuration is OFF");
});

test("with both secrets the build enables platform mode with a read-only registry config", async () => {
  const on = await buildWith({ YARDHUB_PLATFORM_REPOSITORY: "aka30art/YARDHUB-PLATFORM", YARDHUB_PLATFORM_READ_TOKEN: "github_pat_TESTONLY" });
  assert.equal(on.ok, true, on.stderr);
  const json = JSON.parse(on.config.match(/Object\.freeze\((\{.*\})\)/)[1]);
  assert.deepEqual(json, { enabled: true, owner: "aka30art", repo: "YARDHUB-PLATFORM", branch: "main", readToken: "github_pat_TESTONLY" });
  const protectedRepo = await buildWith({ YARDHUB_PLATFORM_REPOSITORY: "aka30art/YARDHUB-DATA", YARDHUB_PLATFORM_READ_TOKEN: "github_pat_TESTONLY" });
  assert.equal(protectedRepo.ok, false, "a protected repository cannot be the registry");
  const classic = await buildWith({ YARDHUB_PLATFORM_REPOSITORY: "aka30art/YARDHUB-PLATFORM", YARDHUB_PLATFORM_READ_TOKEN: "ghp_classic" });
  assert.equal(classic.ok, false, "a classic token is refused");
});

async function walk(dir, out = []) {
  for (const name of await readdir(dir)) {
    if (["node_modules", ".git", "dist", "artifacts", "ci-screens", "functions"].includes(name)) continue;
    const full = join(dir, name);
    if ((await stat(full)).isDirectory()) await walk(full, out); else out.push(full);
  }
  return out;
}

test("no GitHub tokens or other secrets are committed", async () => {
  const files = (await walk(root)).filter(f => /\.(js|mjs|ts|html|css|json|yml|yaml|md)$/.test(f));
  for (const file of files) {
    const text = await readFile(file, "utf8");
    assert.doesNotMatch(text, /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/, relative(root, file) + " contains a classic GitHub token");
    assert.doesNotMatch(text, /\bgithub_pat_[A-Za-z0-9_]{30,}\b/, relative(root, file) + " contains a fine-grained GitHub token");
    assert.doesNotMatch(text, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, relative(root, file) + " contains a private key");
  }
});

test("platform code calls only api.github.com and never Supabase or a CDN", async () => {
  const files = [...await walk(resolve(root, "src/platform")),
    resolve(root, "yardhub/runtime/platform-admin.js"), resolve(root, "yardhub/runtime/platform-company.js"),
    resolve(root, "yardhub/runtime/platform-admin.html"), resolve(root, "yardhub/runtime/platform-config.js")];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    for (const match of text.matchAll(/https?:\/\/([a-zA-Z0-9.-]+)/g)) assert.equal(match[1], "api.github.com", relative(root, file) + " references " + match[1]);
    assert.doesNotMatch(text, /supabase|cdnjs|jsdelivr|unpkg|esm\.sh|googleapis/i, relative(root, file));
  }
});

test("DEV ROOT screens cannot open company YARDHUB data", async () => {
  const admin = await readFile(resolve(root, "yardhub/runtime/platform-admin.js"), "utf8");
  const html = await readFile(resolve(root, "yardhub/runtime/platform-admin.html"), "utf8");
  assert.doesNotMatch(admin, /github-edge-runtime|github-data-store|github-rpc-handlers|loginCompany|decryptSecret|confirmCompanySession|saveCompanySession/, "DEV page imports no company data path");
  assert.doesNotMatch(html, /id="authGate"|id="yardHub"|github-bootstrap\.js|central-bank-client/, "DEV page has no PIN board or company modules");
});
