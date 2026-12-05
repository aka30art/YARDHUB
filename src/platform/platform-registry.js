// YARDHUB multi-company platform registry (GitHub only).
//
// The registry is ONE private GitHub repository that stores only:
//   registry/dev-root.json   the DEV ROOT login (salted PBKDF2 hashes) and the DEV
//                            GitHub token(s) as AES-GCM ciphertext keyed by the DEV password
//   registry/companies.json  company records: name, slug, data repository, company
//                            username, salted password hash, the company's repository
//                            token as AES-GCM ciphertext keyed by the company password,
//                            status and createdAt
// It never stores company users, staff, presets, records, photos or any operational data.
//
// The public site may read the registry with a Contents:read token for that one
// repository. All writes use the DEV token, which exists only in the DEV's browser
// memory after DEV login.

import { encryptSecret, decryptSecret, hashSecret, verifySecret, toBase64, fromBase64, PBKDF2_ITERATIONS, MIN_PBKDF2_ITERATIONS } from "./platform-crypto.js";
import { isProtectedRepository, repositoryKey, createRepositoryGuardedFetch } from "./platform-guard.js";
import { createGitHubDataStore } from "../infrastructure/github-data-store.js";
import { ensureGitHubDatabaseReady } from "../infrastructure/github-database-bootstrap.js";

export const DEV_ROOT_PATH = "registry/dev-root.json";
export const COMPANIES_PATH = "registry/companies.json";
export const COMPANY_REPO_PREFIX = "YARDHUB-C-";
const API = "https://api.github.com";
const USERNAME = /^[A-Za-z0-9_.-]{3,32}$/;
const MIN_PASSWORD = 12;

export class PlatformError extends Error {
  constructor(message, code = "YARDHUB_PLATFORM_ERROR", status = 0) {
    super(message);
    this.name = "PlatformError";
    this.code = code;
    this.status = status;
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const utf8ToBase64 = text => toBase64(encoder.encode(text));
const base64ToUtf8 = value => decoder.decode(fromBase64(String(value || "").replace(/\s+/g, "")));

export function usernameKey(value) { return String(value || "").trim().toLowerCase(); }

export function companySlug(name) {
  return String(name || "").normalize("NFKD").replace(/[^\x00-\x7F]/g, "")
    .toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}

export function companyRepositoryName(slug) { return COMPANY_REPO_PREFIX + slug; }

export function companyTokenAad(companyId, owner, repo) {
  return "yardhub:company-repo-token:v1:" + String(companyId).toLowerCase() + ":" + repositoryKey(owner, repo);
}

export function devTokenAad(platform, username, slot) {
  return "yardhub:dev-root-token:v1:" + repositoryKey(platform.owner, platform.repo) + ":" + usernameKey(username) + ":" + slot;
}

function validatePassword(password, label) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD) {
    throw new PlatformError(label + " must be at least " + MIN_PASSWORD + " characters.", "YARDHUB_WEAK_PASSWORD", 400);
  }
}

function makeCompanyId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const hex = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
  return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-4" + hex.slice(13, 16) + "-a" + hex.slice(17, 20) + "-" + hex.slice(20, 32);
}

// ---------------------------------------------------------------- GitHub REST

export async function githubRequest(fetchImpl, token, method, path, body = undefined) {
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (token) headers.Authorization = "Bearer " + token;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetchImpl(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
  } catch {
    throw new PlatformError("GitHub could not be reached. Check the connection and try again.", "YARDHUB_GITHUB_UNREACHABLE", 0);
  }
  let json = null;
  try { json = await response.json(); } catch { json = null; }
  const scopes = typeof response.headers?.get === "function" ? response.headers.get("x-oauth-scopes") : null;
  return { status: response.status, ok: response.ok, json, scopes };
}

const repoPath = (owner, repo) => "/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo);

function refuseClassicToken(result, label) {
  // Fine-grained tokens do not report OAuth scopes. Classic tokens do; a classic
  // `repo` token can read every private repository of the account.
  const scopes = String(result.scopes || "").split(",").map(s => s.trim()).filter(Boolean);
  if (scopes.length) {
    throw new PlatformError(label + " is a classic token (scopes: " + scopes.join(", ") + "). Use a fine-grained token.", "YARDHUB_CLASSIC_TOKEN", 403);
  }
}

async function listPrivateRepositories(fetchImpl, token) {
  const names = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await githubRequest(fetchImpl, token, "GET", "/user/repos?per_page=100&page=" + page + "&sort=full_name");
    if (!result.ok) {
      if (result.status === 403 || result.status === 404) return { names, complete: false };
      throw new PlatformError("GitHub could not list the token's repositories (" + result.status + ").", "YARDHUB_LIST_FAILED", result.status);
    }
    const list = Array.isArray(result.json) ? result.json : [];
    for (const repo of list) if (repo?.private === true) names.push(String(repo.full_name || "").toLowerCase());
    if (list.length < 100) return { names, complete: true };
  }
  return { names, complete: true };
}

async function expectNoAccess(fetchImpl, token, owner, repo, label) {
  const result = await githubRequest(fetchImpl, token, "GET", repoPath(owner, repo));
  if (result.status === 404 || result.status === 403) return true;
  if (result.ok) throw new PlatformError(label + " can also open " + owner + "/" + repo + ". It must be limited to one repository.", "YARDHUB_TOKEN_TOO_BROAD", 403);
  throw new PlatformError("GitHub could not confirm the token's repository limits (" + result.status + ").", "YARDHUB_ISOLATION_UNVERIFIED", result.status);
}

async function probeContentsWrite(fetchImpl, token, owner, repo) {
  // POST /git/blobs needs Contents: write and creates only an unreferenced object.
  const result = await githubRequest(fetchImpl, token, "POST", repoPath(owner, repo) + "/git/blobs", { content: "YARDHUB platform Contents write probe v1", encoding: "utf-8" });
  if (!result.ok || typeof result.json?.sha !== "string") {
    throw new PlatformError("The token cannot write to " + owner + "/" + repo + " (Contents: read and write is required).", "YARDHUB_WRITE_NOT_VERIFIED", result.status || 403);
  }
}

// Verifies that `token` opens exactly one private repository: the company repository.
// It must NOT open the platform registry or any other company's repository, and must
// not list any other private repository.
export async function verifyCompanyTokenIsolation({ token, owner, repo, platform, otherRepositories = [], fetchImpl = globalThis.fetch, requireWrite = true }) {
  if (!token) throw new PlatformError("A company repository token is required.", "YARDHUB_TOKEN_REQUIRED", 400);
  if (isProtectedRepository(owner, repo, { platform })) {
    throw new PlatformError("This repository is protected and can never hold company data.", "YARDHUB_PROTECTED_REPOSITORY", 403);
  }
  const meta = await githubRequest(fetchImpl, token, "GET", repoPath(owner, repo));
  if (!meta.ok) throw new PlatformError("The company token cannot open " + owner + "/" + repo + " (" + meta.status + ").", "YARDHUB_COMPANY_REPO_UNREACHABLE", meta.status);
  refuseClassicToken(meta, "The company token");
  if (meta.json?.private !== true) throw new PlatformError("The company data repository must be PRIVATE.", "YARDHUB_REPOSITORY_NOT_PRIVATE", 403);
  if (String(meta.json?.full_name || "").toLowerCase() !== repositoryKey(owner, repo)) {
    throw new PlatformError("GitHub returned a different repository than the company record.", "YARDHUB_REPOSITORY_MISMATCH", 403);
  }
  if (meta.json?.archived === true) throw new PlatformError("The company data repository is archived.", "YARDHUB_REPOSITORY_ARCHIVED", 403);
  if (requireWrite && meta.json?.permissions && meta.json.permissions.push !== true) {
    throw new PlatformError("The company token needs Contents: read and write on " + owner + "/" + repo + ".", "YARDHUB_WRITE_NOT_VERIFIED", 403);
  }
  if (platform?.owner && platform?.repo) await expectNoAccess(fetchImpl, token, platform.owner, platform.repo, "The company token");
  for (const other of otherRepositories) {
    if (repositoryKey(other.owner, other.repo) === repositoryKey(owner, repo)) continue;
    await expectNoAccess(fetchImpl, token, other.owner, other.repo, "The company token");
  }
  const listed = await listPrivateRepositories(fetchImpl, token);
  const foreign = listed.names.filter(name => name !== repositoryKey(owner, repo));
  if (foreign.length) {
    throw new PlatformError("The company token can also access another private repository (" + foreign[0] + "). Create a token for the company repository only.", "YARDHUB_TOKEN_TOO_BROAD", 403);
  }
  if (requireWrite) await probeContentsWrite(fetchImpl, token, owner, repo);
  return { owner, repo, fullName: meta.json.full_name, defaultBranch: meta.json.default_branch || "main" };
}

// ----------------------------------------------------------- registry files

async function readJson(fetchImpl, token, platform, path) {
  const result = await githubRequest(fetchImpl, token, "GET", repoPath(platform.owner, platform.repo) + "/contents/" + path.split("/").map(encodeURIComponent).join("/") + "?ref=" + encodeURIComponent(platform.branch || "main"));
  if (result.status === 404) return { value: null, sha: null };
  if (!result.ok) throw new PlatformError("The platform registry could not be read (" + result.status + ").", "YARDHUB_REGISTRY_UNREADABLE", result.status);
  try { return { value: JSON.parse(base64ToUtf8(result.json?.content)), sha: result.json?.sha || null }; }
  catch { throw new PlatformError("The platform registry file " + path + " is not valid JSON.", "YARDHUB_REGISTRY_CORRUPT", 500); }
}

async function writeJson(fetchImpl, token, platform, path, value, sha, message) {
  const body = { message, content: utf8ToBase64(JSON.stringify(value, null, 2) + "\n"), branch: platform.branch || "main" };
  if (sha) body.sha = sha;
  const result = await githubRequest(fetchImpl, token, "PUT", repoPath(platform.owner, platform.repo) + "/contents/" + path.split("/").map(encodeURIComponent).join("/"), body);
  if (result.status === 409 || result.status === 422) throw new PlatformError("The platform registry changed while saving. Refresh and try again.", "YARDHUB_REGISTRY_CONFLICT", 409);
  if (!result.ok) throw new PlatformError("The platform registry could not be saved (" + result.status + "). The DEV token needs Contents: read and write on the registry repository.", "YARDHUB_REGISTRY_WRITE_FAILED", result.status);
  return result.json?.content?.sha || null;
}

const PLATFORM_MODULES = Object.freeze(["GATELOG", "DOWNTIME", "DAILY", "R&M", "BULLETIN", "SKIPS", "BOOKING", "VEHICLES", "STAFF"]);
function normaliseDisabledModules(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const next = [];
  for (const item of value) {
    const key = String(item || "").trim().toUpperCase();
    if (!PLATFORM_MODULES.includes(key) || seen.has(key)) continue;
    seen.add(key);
    next.push(key);
  }
  return next;
}

function publicCompany(record) {
  return Object.freeze({
    id: record.id, name: record.name, slug: record.slug,
    owner: record.repository.owner, repo: record.repository.repo,
    username: record.username, status: record.status, createdAt: record.createdAt,
    disabledModules: normaliseDisabledModules(record.disabledModules)
  });
}

// ---------------------------------------------------------------- registry

export function createPlatformRegistry({
  owner, repo, branch = "main", readToken,
  fetchImpl = globalThis.fetch,
  iterations = PBKDF2_ITERATIONS,
  minIterations = MIN_PBKDF2_ITERATIONS
} = {}) {
  if (!/^[A-Za-z0-9-]+$/.test(String(owner || "")) || !/^[A-Za-z0-9_.-]+$/.test(String(repo || ""))) {
    throw new PlatformError("The platform registry repository is not configured.", "YARDHUB_PLATFORM_NOT_CONFIGURED", 500);
  }
  if (!readToken) throw new PlatformError("The platform registry read token is not configured.", "YARDHUB_PLATFORM_NOT_CONFIGURED", 500);
  if (PROTECTED_KEYS().includes(repositoryKey(owner, repo))) {
    throw new PlatformError("The platform registry cannot be an application or other-app repository.", "YARDHUB_PROTECTED_REPOSITORY", 500);
  }
  const platform = Object.freeze({ owner, repo, branch });
  const kdf = { iterations, minIterations };

  async function readDevRoot(token = readToken) { return readJson(fetchImpl, token, platform, DEV_ROOT_PATH); }
  async function readCompanies(token = readToken) {
    const result = await readJson(fetchImpl, token, platform, COMPANIES_PATH);
    const list = Array.isArray(result.value?.companies) ? result.value.companies : [];
    return { companies: list, sha: result.sha };
  }

  async function verifyPlatformWriteToken(token) {
    const meta = await githubRequest(fetchImpl, token, "GET", repoPath(owner, repo));
    if (!meta.ok) throw new PlatformError("This token cannot open the platform registry repository " + owner + "/" + repo + ".", "YARDHUB_SETUP_TOKEN_REJECTED", meta.status || 403);
    refuseClassicToken(meta, "The DEV registry token");
    if (meta.json?.private !== true) throw new PlatformError("The platform registry repository must be PRIVATE.", "YARDHUB_REPOSITORY_NOT_PRIVATE", 403);
    if (meta.json?.permissions && meta.json.permissions.push !== true) throw new PlatformError("The DEV registry token needs Contents: read and write on " + owner + "/" + repo + ".", "YARDHUB_SETUP_TOKEN_REJECTED", 403);
    await probeContentsWrite(fetchImpl, token, owner, repo);
    const listed = await listPrivateRepositories(fetchImpl, token);
    const foreign = listed.names.filter(name => name !== repositoryKey(owner, repo));
    if (foreign.length) throw new PlatformError("The DEV registry token can also access " + foreign[0] + ". Limit it to the platform registry repository only.", "YARDHUB_TOKEN_TOO_BROAD", 403);
  }

  async function verifyCreatorToken(token) {
    const identity = await githubRequest(fetchImpl, token, "GET", "/user");
    if (!identity.ok) throw new PlatformError("The repository-creation token was rejected by GitHub.", "YARDHUB_CREATOR_TOKEN_REJECTED", identity.status || 403);
    refuseClassicToken(identity, "The repository-creation token");
    if (String(identity.json?.login || "").toLowerCase() !== owner.toLowerCase()) {
      throw new PlatformError("The repository-creation token must belong to " + owner + ".", "YARDHUB_CREATOR_TOKEN_REJECTED", 403);
    }
    // It must not be able to read repository contents (it would read company data).
    const probe = await githubRequest(fetchImpl, token, "GET", repoPath(owner, repo) + "/git/ref/heads/" + branch.split("/").map(encodeURIComponent).join("/"));
    if (probe.ok) throw new PlatformError("The repository-creation token can read repository contents. Give it only 'Repository creation: write' (no Contents permission).", "YARDHUB_TOKEN_TOO_BROAD", 403);
  }

  async function status() {
    const dev = await readDevRoot();
    return { devRootExists: Boolean(dev.value), platform };
  }

  async function setupDevRoot({ username, password, passwordConfirm, pin = "", registryToken, creatorToken = "" }) {
    username = String(username || "").trim();
    if (!USERNAME.test(username)) throw new PlatformError("DEV username must be 3–32 letters, digits, dot, dash or underscore.", "YARDHUB_INVALID_USERNAME", 400);
    validatePassword(password, "DEV password");
    if (passwordConfirm !== undefined && password !== passwordConfirm) throw new PlatformError("DEV password confirmation does not match.", "YARDHUB_PASSWORD_MISMATCH", 400);
    if (pin && !/^[0-9]{4,8}$/.test(pin)) throw new PlatformError("DEV PIN must be 4–8 digits.", "YARDHUB_INVALID_PIN", 400);
    registryToken = String(registryToken || "").trim();
    creatorToken = String(creatorToken || "").trim();
    if (!registryToken) throw new PlatformError("Enter the DEV registry token. It proves you control the platform registry repository.", "YARDHUB_SETUP_TOKEN_REQUIRED", 400);
    // The write-capable registry token is the setup secret: a stranger on the public
    // site cannot produce one, so they cannot claim DEV ROOT.
    await verifyPlatformWriteToken(registryToken);
    if (creatorToken) await verifyCreatorToken(creatorToken);
    const existing = await readDevRoot(registryToken);
    if (existing.value) throw new PlatformError("DEV ROOT is already set up. Sign in instead.", "YARDHUB_DEV_EXISTS", 409);
    const record = {
      schema: 1,
      username,
      usernameKey: usernameKey(username),
      password: await hashSecret(password, kdf),
      pin: pin ? await hashSecret(pin, kdf) : null,
      registryToken: await encryptSecret(registryToken, password, devTokenAad(platform, username, "registry"), kdf),
      creatorToken: creatorToken ? await encryptSecret(creatorToken, password, devTokenAad(platform, username, "creator"), kdf) : null,
      createdAt: new Date().toISOString()
    };
    await writeJson(fetchImpl, registryToken, platform, DEV_ROOT_PATH, record, null, "YARDHUB platform: set up DEV ROOT");
    const companies = await readCompanies(registryToken);
    if (!companies.sha) await writeJson(fetchImpl, registryToken, platform, COMPANIES_PATH, { schema: 1, companies: [] }, null, "YARDHUB platform: empty company list");
    return { username };
  }

  async function loginDev({ username, password, pin = "" }) {
    const { value: record } = await readDevRoot();
    const fail = () => new PlatformError("DEV sign-in failed. Check the username, password and PIN.", "YARDHUB_DEV_LOGIN_FAILED", 401);
    if (!record) throw new PlatformError("DEV ROOT has not been set up yet.", "YARDHUB_DEV_MISSING", 404);
    const passwordOk = await verifySecret(String(password || ""), record.password, kdf);
    if (usernameKey(username) !== record.usernameKey || !passwordOk) throw fail();
    if (record.pin && !(await verifySecret(String(pin || ""), record.pin, kdf))) throw fail();
    let registryToken = await decryptSecret(record.registryToken, password, devTokenAad(platform, record.username, "registry"), kdf);
    let creatorToken = record.creatorToken ? await decryptSecret(record.creatorToken, password, devTokenAad(platform, record.username, "creator"), kdf) : "";
    return createDevSession({ record, getRegistryToken: () => registryToken, getCreatorToken: () => creatorToken, clear: () => { registryToken = ""; creatorToken = ""; } });
  }

  function createDevSession({ record, getRegistryToken, getCreatorToken, clear }) {
    let active = true;
    const token = () => { if (!active) throw new PlatformError("DEV session ended. Sign in again.", "YARDHUB_DEV_SIGNED_OUT", 401); return getRegistryToken(); };

    async function listCompanies() {
      const { companies } = await readCompanies(token());
      return companies.map(publicCompany);
    }

    function planCompany(companies, { name, username }) {
      name = String(name || "").trim();
      if (name.length < 2 || name.length > 80) throw new PlatformError("Company name must be 2–80 characters.", "YARDHUB_INVALID_COMPANY", 400);
      const slug = companySlug(name);
      if (slug.length < 2) throw new PlatformError("Company name needs at least two letters or digits.", "YARDHUB_INVALID_COMPANY", 400);
      username = String(username || "").trim();
      if (!USERNAME.test(username)) throw new PlatformError("Company username must be 3–32 letters, digits, dot, dash or underscore.", "YARDHUB_INVALID_USERNAME", 400);
      if (usernameKey(username) === record.usernameKey) throw new PlatformError("The company username cannot be the DEV username.", "YARDHUB_USERNAME_TAKEN", 409);
      if (companies.some(c => c.usernameKey === usernameKey(username))) throw new PlatformError("That company username is already used.", "YARDHUB_USERNAME_TAKEN", 409);
      if (companies.some(c => c.slug === slug)) throw new PlatformError("A company with that name already exists.", "YARDHUB_COMPANY_EXISTS", 409);
      const repo = companyRepositoryName(slug);
      if (isProtectedRepository(owner, repo, { platform })) throw new PlatformError("That repository name is protected.", "YARDHUB_PROTECTED_REPOSITORY", 403);
      return { name, slug, username, repo };
    }

    // Step 1 (optional): create the empty private repository with the creator token.
    async function createCompanyRepository({ name, username }) {
      const { companies } = await readCompanies(token());
      const plan = planCompany(companies, { name, username });
      const creator = getCreatorToken();
      if (!creator) throw new PlatformError("No repository-creation token is saved. Create the private repository " + owner + "/" + plan.repo + " on GitHub (with a README), then continue.", "YARDHUB_CREATOR_TOKEN_MISSING", 400);
      const existing = await githubRequest(fetchImpl, creator, "GET", repoPath(owner, plan.repo));
      if (existing.ok) throw new PlatformError("Repository " + owner + "/" + plan.repo + " already exists. Choose another company name.", "YARDHUB_REPOSITORY_EXISTS", 409);
      const created = await githubRequest(fetchImpl, creator, "POST", "/user/repos", {
        name: plan.repo, private: true, auto_init: true,
        description: "YARDHUB company data (" + plan.name + "). Private.",
        has_issues: false, has_projects: false, has_wiki: false
      });
      if (!created.ok) throw new PlatformError((created.json?.message || "GitHub refused to create the repository") + ". The repository-creation token needs 'Repository creation: write'.", "YARDHUB_CREATE_REPOSITORY_FAILED", created.status);
      if (created.json?.private !== true || String(created.json?.full_name || "").toLowerCase() !== repositoryKey(owner, plan.repo)) {
        throw new PlatformError("GitHub did not create the exact private repository requested.", "YARDHUB_CREATE_REPOSITORY_FAILED", 403);
      }
      return { owner, repo: plan.repo, slug: plan.slug, htmlUrl: created.json.html_url || null };
    }

    // Step 2: verify the company's own fine-grained token, prepare the empty schema in
    // the new repository and save the encrypted company record.
    async function registerCompany({ name, username, password, passwordConfirm, companyToken, repo: overrideRepo = null }) {
      validatePassword(password, "Company password");
      if (passwordConfirm !== undefined && password !== passwordConfirm) throw new PlatformError("Company password confirmation does not match.", "YARDHUB_PASSWORD_MISMATCH", 400);
      const { companies, sha } = await readCompanies(token());
      const plan = planCompany(companies, { name, username });
      const repo = overrideRepo || plan.repo;
      if (repositoryKey(owner, repo) !== repositoryKey(owner, plan.repo)) throw new PlatformError("Company repositories must be named " + plan.repo + ".", "YARDHUB_REPOSITORY_NAME", 400);
      if (companies.some(c => repositoryKey(c.repository.owner, c.repository.repo) === repositoryKey(owner, repo))) {
        throw new PlatformError("That repository already belongs to a company.", "YARDHUB_REPOSITORY_TAKEN", 409);
      }
      companyToken = String(companyToken || "").trim();
      const verified = await verifyCompanyTokenIsolation({
        token: companyToken, owner, repo, platform,
        otherRepositories: companies.map(c => c.repository), fetchImpl, requireWrite: true
      });
      // The public site's registry read token must not be able to open company data.
      await expectNoAccess(fetchImpl, readToken, owner, repo, "The platform read token");
      // The repository must be new and empty: nothing is imported from anywhere.
      const branchName = verified.defaultBranch;
      const pinnedFetch = createRepositoryGuardedFetch({ owner, repo, fetchImpl });
      const tree = await githubRequest(pinnedFetch, companyToken, "GET", repoPath(owner, repo) + "/git/trees/" + encodeURIComponent(branchName) + "?recursive=1");
      if (!tree.ok) throw new PlatformError("The new company repository needs at least one commit (create it with a README).", "YARDHUB_REPOSITORY_EMPTY_NO_COMMIT", tree.status);
      const paths = (tree.json?.tree || []).map(e => String(e.path || ""));
      const unexpected = paths.filter(p => !/^(README(\.md)?|LICENSE(\.md|\.txt)?|\.gitignore)$/i.test(p));
      if (unexpected.length) throw new PlatformError("The company repository is not empty (" + unexpected[0] + "). Use a brand-new repository.", "YARDHUB_REPOSITORY_NOT_EMPTY", 409);
      // Empty YARDHUB structure only (39 empty tables). No users, staff, presets or records.
      const store = createGitHubDataStore({ owner, repo, branch: branchName, token: companyToken, systemId: "YARDHUB-PRIMARY", fetchImpl: pinnedFetch, cacheStorage: { getItem: () => null, setItem: () => {} } });
      const previousCode = globalThis.__YARDHUB_BOOTSTRAP_CODE__;
      try { await ensureGitHubDatabaseReady({ store }); }
      finally { globalThis.__YARDHUB_BOOTSTRAP_CODE__ = previousCode ?? null; if (previousCode === undefined) delete globalThis.__YARDHUB_BOOTSTRAP_CODE__; }
      const id = makeCompanyId();
      const record = {
        id, name: plan.name, slug: plan.slug,
        repository: { owner, repo, branch: branchName },
        username: plan.username, usernameKey: usernameKey(plan.username),
        password: await hashSecret(password, kdf),
        repositoryToken: await encryptSecret(companyToken, password, companyTokenAad(id, owner, repo), kdf),
        status: "active",
        disabledModules: [],
        createdAt: new Date().toISOString()
      };
      companyToken = "";
      await writeJson(fetchImpl, token(), platform, COMPANIES_PATH, { schema: 1, companies: [...companies, record] }, sha, "YARDHUB platform: add company " + plan.slug);
      return publicCompany(record);
    }

    async function updateCompany(id, mutate, message) {
      const { companies, sha } = await readCompanies(token());
      const index = companies.findIndex(c => c.id === id);
      if (index < 0) throw new PlatformError("Company not found.", "YARDHUB_COMPANY_NOT_FOUND", 404);
      const next = companies.map(c => ({ ...c }));
      await mutate(next[index], next);
      await writeJson(fetchImpl, token(), platform, COMPANIES_PATH, { schema: 1, companies: next }, sha, message);
      return publicCompany(next[index]);
    }

    async function setCompanyStatus(id, nextStatus) {
      if (!["active", "disabled"].includes(nextStatus)) throw new PlatformError("Invalid company status.", "YARDHUB_INVALID_STATUS", 400);
      return updateCompany(id, company => { company.status = nextStatus; company.statusChangedAt = new Date().toISOString(); }, "YARDHUB platform: company " + nextStatus);
    }

    // Disable / enable modules for a company. STAFF MANAGEMENT can never be
    // disabled: it is needed to administer the company, and disabling it
    // company-wide would lock the company's own owner out of administration.
    // DAILY is not built yet; recording it here has no visible effect until
    // DAILY ships. The toggle takes effect on the company's next sign-in.
    async function setCompanyModules(id, disabledModules) {
      const next = normaliseDisabledModules(disabledModules);
      if (next.includes("STAFF")) throw new PlatformError("STAFF MANAGEMENT cannot be disabled — it is needed to administer the company.", "YARDHUB_INVALID_MODULES", 400);
      return updateCompany(id, company => { company.disabledModules = next; company.modulesChangedAt = new Date().toISOString(); }, "YARDHUB platform: update company modules");
    }

    // REMOVE straight away — no 30-day restore window, no scheduler, no
    // "removed" status (user decision, 3 Dec 2026). The registry record is
    // removed, so the company can no longer sign in. The company's private
    // data repository is NOT deleted or archived by this method: no token
    // available to DEV ROOT has repository-administration rights on it, so
    // deleting it would have to be faked. The repository stays on GitHub
    // (owner/YARDHUB-C-<SLUG>) and DEV must delete or archive it manually
    // on GitHub if the data should go too. Users already signed in stay
    // signed in until they log out.
    async function removeCompany(id, confirmName) {
      const { companies, sha } = await readCompanies(token());
      const index = companies.findIndex(c => c.id === id);
      if (index < 0) throw new PlatformError("Company not found.", "YARDHUB_COMPANY_NOT_FOUND", 404);
      const company = companies[index];
      if (String(confirmName || "").trim() !== String(company.name || "").trim()) {
        throw new PlatformError("Type the company name exactly to remove it.", "YARDHUB_CONFIRM_MISMATCH", 400);
      }
      const removed = { id: company.id, name: company.name, slug: company.slug, owner: company.repository.owner, repo: company.repository.repo, removedAt: new Date().toISOString(), removedBy: record.username };
      const next = companies.filter(c => c.id !== id);
      await writeJson(fetchImpl, token(), platform, COMPANIES_PATH, { schema: 1, companies: next }, sha, "YARDHUB platform: remove company " + company.slug);
      return removed;
    }

    // The company token is encrypted with the company password, never with the DEV
    // password. A reset therefore needs the company token pasted again (or the old
    // company password). DEV can never decrypt a company token on its own.
    async function resetCompanyPassword({ id, newPassword, newPasswordConfirm, companyToken = "", oldPassword = "" }) {
      validatePassword(newPassword, "New company password");
      if (newPasswordConfirm !== undefined && newPassword !== newPasswordConfirm) throw new PlatformError("New password confirmation does not match.", "YARDHUB_PASSWORD_MISMATCH", 400);
      return updateCompany(id, async (company, all) => {
        const { owner: o, repo: r } = company.repository;
        let plain = String(companyToken || "").trim();
        if (!plain && oldPassword) plain = await decryptSecret(company.repositoryToken, oldPassword, companyTokenAad(company.id, o, r), kdf);
        if (!plain) throw new PlatformError("Paste the company's repository token (or enter the old company password) to reset the password.", "YARDHUB_TOKEN_REQUIRED", 400);
        await verifyCompanyTokenIsolation({ token: plain, owner: o, repo: r, platform, otherRepositories: all.map(c => c.repository), fetchImpl, requireWrite: true });
        company.password = await hashSecret(newPassword, kdf);
        company.repositoryToken = await encryptSecret(plain, newPassword, companyTokenAad(company.id, o, r), kdf);
        company.passwordChangedAt = new Date().toISOString();
        plain = "";
      }, "YARDHUB platform: reset company password");
    }

    function logout() { active = false; clear(); }

    // Deliberately NO method that decrypts a company token or opens company data.
    return Object.freeze({
      username: record.username,
      canCreateRepositories: Boolean(getCreatorToken()),
      platform,
      listCompanies, createCompanyRepository, registerCompany, setCompanyStatus, setCompanyModules, removeCompany, resetCompanyPassword, logout,
      get active() { return active; }
    });
  }

  // Company sign-in: returns a session pinned to that company's repository only.
  async function loginCompany({ username, password }) {
    const fail = () => new PlatformError("Company sign-in failed. Check the company username and password.", "YARDHUB_COMPANY_LOGIN_FAILED", 401);
    const { companies } = await readCompanies();
    const company = companies.find(c => c.usernameKey === usernameKey(username));
    if (!company) { await hashSecret(String(password || ""), kdf).catch(() => null); throw fail(); }
    const passwordOk = await verifySecret(String(password || ""), company.password, kdf);
    if (!passwordOk) throw fail();
    if (company.status !== "active") throw new PlatformError("This company account is disabled. Contact the platform administrator.", "YARDHUB_COMPANY_DISABLED", 403);
    const { owner: o, repo: r, branch: b } = company.repository;
    if (isProtectedRepository(o, r, { platform })) throw new PlatformError("This company points at a protected repository.", "YARDHUB_PROTECTED_REPOSITORY", 403);
    const token = await decryptSecret(company.repositoryToken, password, companyTokenAad(company.id, o, r), kdf);
    const verified = await verifyCompanyTokenIsolation({
      token, owner: o, repo: r, platform,
      otherRepositories: companies.filter(c => c.id !== company.id).map(c => c.repository),
      fetchImpl, requireWrite: false
    });
    return { companyId: company.id, name: company.name, owner: o, repo: r, branch: b || verified.defaultBranch, token, disabledModules: normaliseDisabledModules(company.disabledModules) };
  }

  // Re-check a restored tab session: company still exists, active and on the same repository.
  async function confirmCompanySession({ companyId, owner: o, repo: r, token }) {
    const { companies } = await readCompanies();
    const company = companies.find(c => c.id === companyId);
    if (!company) throw new PlatformError("This company no longer exists.", "YARDHUB_COMPANY_NOT_FOUND", 404);
    if (company.status !== "active") throw new PlatformError("This company account is disabled.", "YARDHUB_COMPANY_DISABLED", 403);
    if (repositoryKey(company.repository.owner, company.repository.repo) !== repositoryKey(o, r)) throw new PlatformError("Company repository changed. Sign in again.", "YARDHUB_REPOSITORY_MISMATCH", 403);
    // Lighter re-check on reload: platform registry and private-repository listing.
    await verifyCompanyTokenIsolation({ token, owner: o, repo: r, platform, otherRepositories: [], fetchImpl, requireWrite: false });
    return { companyId, name: company.name, owner: o, repo: r, branch: company.repository.branch || "main", token, disabledModules: normaliseDisabledModules(company.disabledModules) };
  }

  return Object.freeze({ platform, status, setupDevRoot, loginDev, loginCompany, confirmCompanySession, readCompanies: () => readCompanies().then(r => r.companies.map(publicCompany)) });
}

function PROTECTED_KEYS() { return ["aka30art/downtime", "aka30art/downtimeui", "aka30art/yardhub", "aka30art/yardhub-data"]; }
