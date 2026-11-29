import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const output = resolve(root, "dist");
const runtime = resolve(root, "yardhub/runtime");
const infrastructure = resolve(root, "src/infrastructure");
const platformSource = resolve(root, "src/platform");

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

// Publish the preserved YARDHUB runtime as the actual Pages root.
// The generic DOWNTIMEUI installer is deliberately not copied into the site.
await cp(runtime, output, { recursive: true });
await mkdir(resolve(output, "src"), { recursive: true });
await cp(infrastructure, resolve(output, "src/infrastructure"), { recursive: true });
await cp(platformSource, resolve(output, "src/platform"), { recursive: true });

// The runtime normally lives at /yardhub/runtime and imports ../../src.
// Once promoted to the Pages root, those imports resolve from ./src instead.
for (const file of ["github-bootstrap.js", "github-edge-runtime.js", "platform-company.js", "platform-admin.js"]) {
  const path = resolve(output, file);
  const source = await readFile(path, "utf8");
  const rewritten = source.replaceAll("../../src/infrastructure/", "./src/infrastructure/").replaceAll("../../src/platform/", "./src/platform/");
  if (rewritten === source || !/\.\/src\/(infrastructure|platform)\//.test(rewritten) || rewritten.includes("../../src/")) {
    throw new Error("Expected GitHub infrastructure imports were not rewritten in " + file);
  }
  await writeFile(path, rewritten, "utf8");
}

// Multi-company (platform) mode. OFF unless BOTH secrets are present at build time:
//   YARDHUB_PLATFORM_REPOSITORY   owner/repo of the private platform registry repository
//   YARDHUB_PLATFORM_READ_TOKEN   fine-grained token: that repository only, Contents: read
// Optional: YARDHUB_PLATFORM_BRANCH (default main). Without them the committed
// platform-config.js (enabled: false) is published and the site is the single-company app.
const platformRepository = String(process.env.YARDHUB_PLATFORM_REPOSITORY || "").trim();
const platformReadToken = String(process.env.YARDHUB_PLATFORM_READ_TOKEN || "").trim();
if (platformRepository && platformReadToken) {
  const match = platformRepository.match(/^([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)$/);
  if (!match) throw new Error("YARDHUB_PLATFORM_REPOSITORY must be owner/repo.");
  const key = platformRepository.toLowerCase();
  if (["aka30art/downtime", "aka30art/downtimeui", "aka30art/yardhub", "aka30art/yardhub-data"].includes(key)) {
    throw new Error("The platform registry cannot be an application or other-app repository.");
  }
  if (platformReadToken.startsWith("ghp_")) {
    throw new Error("YARDHUB_PLATFORM_READ_TOKEN must be a fine-grained token (github_pat_…), not a classic token.");
  }
  const branch = String(process.env.YARDHUB_PLATFORM_BRANCH || "main").trim() || "main";
  const config = { enabled: true, owner: match[1], repo: match[2], branch, readToken: platformReadToken };
  await writeFile(resolve(output, "platform-config.js"),
    "// Generated at Pages build time (multi-company mode ON). Read-only registry token.\n" +
    "export const YARDHUB_PLATFORM_CONFIG = Object.freeze(" + JSON.stringify(config) + ");\n", "utf8");
  process.stdout.write("Multi-company platform mode: ON (registry " + match[1] + "/" + match[2] + ").\n");
} else {
  if (platformRepository || platformReadToken) process.stdout.write("Multi-company platform mode: OFF (both YARDHUB_PLATFORM_REPOSITORY and YARDHUB_PLATFORM_READ_TOKEN are required).\n");
  else process.stdout.write("Multi-company platform mode: OFF (no platform secrets).\n");
}

await writeFile(resolve(output, ".nojekyll"), "", "utf8");

const entry = await readFile(resolve(output, "index.html"), "utf8");
for (const marker of [
  'id="authGate"',
  'id="yardHub"',
  'id="yardhub-github-connect-overlay"',
  'github-bootstrap.js'
]) {
  if (!entry.includes(marker)) throw new Error("Published YARDHUB entry is missing required marker: " + marker);
}
if (entry.includes("src/installer.js") || entry.includes("installerRoot")) {
  throw new Error("The generic installer must not be included in the published YARDHUB entry.");
}

process.stdout.write("Built pure YARDHUB Pages site at dist/ (original application UI + GitHub-native data infrastructure; no generic installer).\\n");
