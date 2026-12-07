import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";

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

// Cache-bust the sign-in chain (round-2 fix). One version token per deploy:
// the git HEAD short SHA when the build runs from a checkout (GitHub Actions
// always does); a build timestamp otherwise, so a local build without git
// still changes the URL on every deploy. The token is injected into the
// script tags and the import specifiers of the six files that decide what
// the sign-in screen shows, so no phone can keep running old sign-in code
// in an old tab after a reload. The ?v= discipline already exists for every
// other script; this extends it to the files it was missing from. Every
// other ?v= value stays exactly as committed.
async function buildVersionToken(){
  try{
    const {stdout}=await promisify(execFile)("git",["rev-parse","--short","HEAD"],{cwd:root});
    const sha=String(stdout||"").trim();
    if(/^[0-9a-f]{7,40}$/.test(sha))return sha;
  }catch{}
  const now=new Date(),pad=value=>String(value).padStart(2,"0");
  return "build-"+now.getUTCFullYear()+pad(now.getUTCMonth()+1)+pad(now.getUTCDate())+"-"+pad(now.getUTCHours())+pad(now.getUTCMinutes())+pad(now.getUTCSeconds());
}
const versionToken=await buildVersionToken();
const versionedScripts=["yardhub-storage-scope.js","yardhub-boot-gate.js","github-bootstrap.js"];
const versionedImports=["./github-edge-runtime.js","./platform-config.js","./platform-company.js"];
for(const entry of await readdir(output)){
  if(!entry.endsWith(".html"))continue;
  const path=resolve(output,entry);
  const source=await readFile(path,"utf8");
  let rewritten=source;
  for(const name of versionedScripts){
    if(rewritten.includes(name+"?v="))throw new Error("Sign-in script already carries a version query in "+entry+": "+name);
    rewritten=rewritten.replaceAll('src="'+name+'"','src="'+name+"?v="+versionToken+'"');
  }
  if(rewritten!==source)await writeFile(path,rewritten,"utf8");
}
const versionedEntry=await readFile(resolve(output,"index.html"),"utf8");
for(const name of versionedScripts){
  if(!versionedEntry.includes('src="'+name+"?v="+versionToken+'"'))throw new Error("Sign-in script was not versioned in the published entry: "+name);
}
for(const file of ["github-bootstrap.js","platform-admin.js"]){
  const path=resolve(output,file);
  const source=await readFile(path,"utf8");
  let rewritten=source;
  for(const specifier of versionedImports){
    if(rewritten.includes(specifier+"?v="))throw new Error("Sign-in import already carries a version query in "+file+": "+specifier);
    rewritten=rewritten.replaceAll('"'+specifier+'"','"'+specifier+"?v="+versionToken+'"');
  }
  if(rewritten!==source)await writeFile(path,rewritten,"utf8");
}
const versionedBootstrap=await readFile(resolve(output,"github-bootstrap.js"),"utf8");
for(const specifier of versionedImports){
  if(!versionedBootstrap.includes('"'+specifier+"?v="+versionToken+'"'))throw new Error("Sign-in import was not versioned in github-bootstrap.js: "+specifier);
}
const versionedAdmin=await readFile(resolve(output,"platform-admin.js"),"utf8");
if(!versionedAdmin.includes('"./platform-config.js?v='+versionToken+'"'))throw new Error("Sign-in import was not versioned in platform-admin.js: ./platform-config.js");
process.stdout.write("Sign-in chain version token: "+versionToken+".\n");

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

// Inline-script syntax guard (sign-in fix, round 3). The sign-in page's main
// inline script once shipped with an unescaped apostrophe inside a
// single-quoted string ("A role's department…"), which made the whole script
// fail to parse — so the USER list, RESET LOGIN FORM and the PIN pad were all
// dead — while nothing in the repo checks or the build ever parsed an inline
// <script>. Extract every inline script from every built HTML entry and
// node --check it; a parse error fails the build before anything ships.
const inlineCheckDir = await mkdtemp(join(tmpdir(), "yardhub-inline-script-"));
try {
  for (const htmlEntry of await readdir(output)) {
    if (!htmlEntry.endsWith(".html")) continue;
    const htmlPath = resolve(output, htmlEntry);
    const htmlSource = await readFile(htmlPath, "utf8");
    const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let scriptMatch, scriptIndex = 0;
    while ((scriptMatch = scriptPattern.exec(htmlSource)) !== null) {
      const attrs = scriptMatch[1] || "";
      if (/\bsrc\s*=/.test(attrs)) continue;
      const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
      const scriptType = (typeMatch ? typeMatch[1] : "").trim().toLowerCase();
      if (scriptType && scriptType !== "text/javascript" && scriptType !== "module") continue;
      const scriptBody = scriptMatch[2];
      if (!scriptBody.trim()) continue;
      scriptIndex += 1;
      const tmpPath = join(inlineCheckDir, "inline-" + scriptIndex + (scriptType === "module" ? ".mjs" : ".js"));
      await writeFile(tmpPath, scriptBody, "utf8");
      try {
        await promisify(execFile)(process.execPath, ["--check", tmpPath]);
      } catch (error) {
        const detail = String((error && error.stderr) || (error && error.message) || error).trim();
        throw new Error("Inline <script> #" + scriptIndex + " in built " + htmlEntry + " failed node --check:\n" + detail);
      }
    }
  }
} finally {
  await rm(inlineCheckDir, { recursive: true, force: true });
}
process.stdout.write("Inline <script> syntax check passed for built HTML entries.\n");

process.stdout.write("Built pure YARDHUB Pages site at dist/ (original application UI + GitHub-native data infrastructure; no generic installer).\\n");
