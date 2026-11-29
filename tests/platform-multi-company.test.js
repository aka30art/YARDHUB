// Multi-company platform: DEV ROOT, company registry, token isolation, encryption.
// Runs against an in-memory fake GitHub. No real tokens or repositories.
import test from "node:test";
import assert from "node:assert/strict";
import { createFakeGitHubMulti } from "./support/fake-github-multi.mjs";
import { createPlatformRegistry, verifyCompanyTokenIsolation, companyTokenAad, COMPANIES_PATH, DEV_ROOT_PATH } from "../src/platform/platform-registry.js";
import { encryptSecret, decryptSecret, hashSecret, verifySecret } from "../src/platform/platform-crypto.js";
import { createRepositoryGuardedFetch, isProtectedRepository } from "../src/platform/platform-guard.js";
import { saveGitHubConnection, protectGitHubRepository, clearGitHubConnection } from "../src/infrastructure/github-connection.js";

const KDF = { iterations: 1000, minIterations: 1000 };
const PLATFORM = "YARDHUB-PLATFORM";
const DEV_PASSWORD = "dev-root-password-1";
const A_PASSWORD = "company-a-password", B_PASSWORD = "company-b-password";

function world() {
  const gh = createFakeGitHubMulti();
  gh.addRepository(PLATFORM);
  // The single-company test data repository with operational data: must never be copied.
  gh.addRepository("YARDHUB-APP-DATA", { files: { "database/yardhub-primary/tables/downtime_central_bank.json": JSON.stringify({ rows: [{ id: 1, payload: { users: [{ username: "TESTUSER" }], staff: { roster: ["TEST STAFF"] }, appData: { areas: ["TEST AREA"] } } }] }) } });
  gh.addRepository("YARDHUB-DATA", { files: { "database/x.json": "{\"secret\":\"other app\"}" } });
  gh.addToken("read-token", { repos: [PLATFORM], contents: "read" });
  gh.addToken("registry-token", { repos: [PLATFORM], contents: "write" });
  gh.addToken("creator-token", { repos: "all", contents: "none", creation: true });
  gh.addToken("classic-token", { repos: "all", contents: "write", creation: true, scopes: "repo, workflow" });
  gh.addToken("broad-registry-token", { repos: [PLATFORM, "YARDHUB-APP-DATA"], contents: "write" });
  const registry = createPlatformRegistry({ owner: "aka30art", repo: PLATFORM, readToken: "read-token", fetchImpl: gh.fetchImpl, ...KDF });
  return { gh, registry };
}

async function withDev() {
  const w = world();
  await w.registry.setupDevRoot({ username: "rootdev", password: DEV_PASSWORD, passwordConfirm: DEV_PASSWORD, pin: "2580", registryToken: "registry-token", creatorToken: "creator-token" });
  const dev = await w.registry.loginDev({ username: "rootdev", password: DEV_PASSWORD, pin: "2580" });
  return { ...w, dev };
}

async function addCompany(w, name, username, password, token) {
  const created = await w.dev.createCompanyRepository({ name, username });
  w.gh.addToken(token, { repos: [created.repo], contents: "write" });
  const company = await w.dev.registerCompany({ name, username, password, passwordConfirm: password, companyToken: token });
  return { created, company };
}

test("password hashing and AES-GCM token encryption are bound to password and record", async () => {
  const hash = await hashSecret("correct horse", KDF);
  assert.equal(await verifySecret("correct horse", hash, KDF), true);
  assert.equal(await verifySecret("wrong horse", hash, KDF), false);
  const aadA = companyTokenAad("11111111-1111-4111-a111-111111111111", "aka30art", "YARDHUB-C-A");
  const aadB = companyTokenAad("22222222-2222-4222-a222-222222222222", "aka30art", "YARDHUB-C-B");
  const blob = await encryptSecret("github_pat_company_a", A_PASSWORD, aadA, KDF);
  assert.doesNotMatch(JSON.stringify(blob), /github_pat_company_a/);
  assert.equal(await decryptSecret(blob, A_PASSWORD, aadA, KDF), "github_pat_company_a");
  await assert.rejects(decryptSecret(blob, B_PASSWORD, aadA, KDF), /could not be unlocked/, "wrong password cannot decrypt");
  await assert.rejects(decryptSecret(blob, A_PASSWORD, aadB, KDF), /could not be unlocked/, "company A ciphertext cannot be used as company B");
  await assert.rejects(hashSecret("x", { iterations: 10, minIterations: 1000 }), /strength/);
});

test("DEV ROOT setup needs a write-capable registry token and happens only once", async () => {
  const { gh, registry } = world();
  assert.equal((await registry.status()).devRootExists, false);
  const base = { username: "rootdev", password: DEV_PASSWORD, passwordConfirm: DEV_PASSWORD };
  await assert.rejects(registry.setupDevRoot({ ...base, registryToken: "" }), /registry token/i);
  await assert.rejects(registry.setupDevRoot({ ...base, registryToken: "read-token" }), /cannot write|Contents: read and write/, "a read-only token is not a setup secret");
  await assert.rejects(registry.setupDevRoot({ ...base, registryToken: "classic-token" }), /classic token/);
  await assert.rejects(registry.setupDevRoot({ ...base, registryToken: "broad-registry-token" }), /can also access/);
  await assert.rejects(registry.setupDevRoot({ ...base, registryToken: "registry-token", creatorToken: "registry-token" }), /token/i, "creator token must be the account's creation-only token");
  await assert.rejects(registry.setupDevRoot({ ...base, password: "short", passwordConfirm: "short", registryToken: "registry-token" }), /at least 12/);
  await registry.setupDevRoot({ ...base, pin: "2580", registryToken: "registry-token", creatorToken: "creator-token" });
  const stored = gh.readFile(PLATFORM, DEV_ROOT_PATH);
  assert.doesNotMatch(stored, /registry-token|creator-token|dev-root-password/, "DEV tokens and password are never stored in plaintext");
  assert.match(stored, /PBKDF2-SHA256/); assert.match(stored, /AES-256-GCM/);
  assert.equal((await registry.status()).devRootExists, true);
  await assert.rejects(registry.setupDevRoot({ ...base, registryToken: "registry-token" }), /already set up/);
  await assert.rejects(registry.loginDev({ username: "rootdev", password: "wrong-password-123", pin: "2580" }), /DEV sign-in failed/);
  await assert.rejects(registry.loginDev({ username: "rootdev", password: DEV_PASSWORD, pin: "0000" }), /DEV sign-in failed/);
  const dev = await registry.loginDev({ username: "rootdev", password: DEV_PASSWORD, pin: "2580" });
  assert.equal(dev.canCreateRepositories, true);
  dev.logout();
  await assert.rejects(dev.listCompanies(), /session ended/);
});

test("create company: new empty private repository, empty schema, nothing copied, encrypted token", async () => {
  const w = await withDev();
  const { created, company } = await addCompany(w, "Acme Recycling", "acme", A_PASSWORD, "pat-a");
  assert.equal(created.repo, "YARDHUB-C-ACME-RECYCLING");
  assert.equal(company.status, "active");
  const files = w.gh.listFiles(created.repo);
  assert.equal(files.filter(f => f.includes("/tables/")).length, 39, "39 empty tables");
  for (const f of files) assert.match(f, /^(README\.md|database\/yardhub-primary\/)/, "only README and the empty schema: " + f);
  const bank = JSON.parse(w.gh.readFile(created.repo, "database/yardhub-primary/tables/downtime_central_bank.json")).rows[0].payload;
  assert.deepEqual(bank.users, [], "no users (no in-company DEV is created)");
  assert.deepEqual(bank.staff, { roster: [], profiles: {} });
  assert.deepEqual(bank.appData, {});
  const allText = files.map(f => w.gh.readFile(created.repo, f)).join("\n");
  assert.doesNotMatch(allText, /TESTUSER|TEST STAFF|TEST AREA|other app/, "nothing from other repositories");
  for (const f of files.filter(f => f.includes("/tables/") && !/central_bank|shared_state|config_state|tier_config|roots_bootstrap/.test(f))) {
    assert.deepEqual(JSON.parse(w.gh.readFile(created.repo, f)).rows, [], f + " starts empty");
  }
  const registryText = w.gh.readFile(PLATFORM, COMPANIES_PATH);
  assert.doesNotMatch(registryText, /pat-a|company-a-password/, "company token and password never stored in plaintext");
  const record = JSON.parse(registryText).companies[0];
  assert.deepEqual(Object.keys(record).sort(), ["createdAt", "id", "name", "password", "repository", "repositoryToken", "slug", "status", "username", "usernameKey"].sort(), "registry stores only the company record");
  await assert.rejects(addCompany(w, "Acme Recycling", "acme2", A_PASSWORD, "pat-dup"), /already exists/);
  await assert.rejects(w.dev.registerCompany({ name: "Other", username: "acme", password: A_PASSWORD, companyToken: "x" }), /already used/);
});

test("a company token that can reach another private repository or the registry is rejected", async () => {
  const w = await withDev();
  await addCompany(w, "Acme", "acme", A_PASSWORD, "pat-a");
  const created = await w.dev.createCompanyRepository({ name: "Bravo", username: "bravo" });
  w.gh.addToken("pat-b-broad", { repos: [created.repo, "YARDHUB-APP-DATA"], contents: "write" });
  await assert.rejects(w.dev.registerCompany({ name: "Bravo", username: "bravo", password: B_PASSWORD, companyToken: "pat-b-broad" }), /can also (access|open)/);
  w.gh.addToken("pat-b-sees-a", { repos: [created.repo, "YARDHUB-C-ACME"], contents: "write" });
  await assert.rejects(w.dev.registerCompany({ name: "Bravo", username: "bravo", password: B_PASSWORD, companyToken: "pat-b-sees-a" }), /can also open aka30art\/YARDHUB-C-ACME/);
  w.gh.addToken("pat-b-registry", { repos: [created.repo, PLATFORM], contents: "write" });
  await assert.rejects(w.dev.registerCompany({ name: "Bravo", username: "bravo", password: B_PASSWORD, companyToken: "pat-b-registry" }), /can also open aka30art\/YARDHUB-PLATFORM/);
  w.gh.addToken("pat-b-readonly", { repos: [created.repo], contents: "read" });
  await assert.rejects(w.dev.registerCompany({ name: "Bravo", username: "bravo", password: B_PASSWORD, companyToken: "pat-b-readonly" }), /read and write/);
  w.gh.addToken("pat-b-classic", { repos: "all", contents: "write", scopes: "repo" });
  await assert.rejects(w.dev.registerCompany({ name: "Bravo", username: "bravo", password: B_PASSWORD, companyToken: "pat-b-classic" }), /classic token/);
  w.gh.addToken("pat-b", { repos: [created.repo], contents: "write" });
  const ok = await w.dev.registerCompany({ name: "Bravo", username: "bravo", password: B_PASSWORD, companyToken: "pat-b" });
  assert.equal(ok.repo, "YARDHUB-C-BRAVO");
});

test("the public platform read token cannot read a company repository", async () => {
  const w = await withDev();
  await addCompany(w, "Acme", "acme", A_PASSWORD, "pat-a");
  for (const path of ["", "/contents/database/yardhub-primary/tables/downtime_central_bank.json?ref=main", "/git/trees/main?recursive=1"]) {
    const response = await w.gh.fetchImpl("https://api.github.com/repos/aka30art/YARDHUB-C-ACME" + path, { headers: { Authorization: "Bearer read-token" } });
    assert.equal(response.status, 404, "read token on company repo " + path);
  }
  // If the configured read token could open the new company repository, creation is refused.
  const gh = w.gh;
  gh.tokens.get("read-token").access.add("aka30art/yardhub-c-bravo");
  const created = await w.dev.createCompanyRepository({ name: "Bravo", username: "bravo" });
  gh.addToken("pat-b", { repos: [created.repo], contents: "write" });
  await assert.rejects(w.dev.registerCompany({ name: "Bravo", username: "bravo", password: B_PASSWORD, companyToken: "pat-b" }), /platform read token can also open/);
});

test("company login: password, disabled status, AAD binding and pinning to one repository", async () => {
  const w = await withDev();
  await addCompany(w, "Acme", "acme", A_PASSWORD, "pat-a");
  await addCompany(w, "Bravo", "bravo", B_PASSWORD, "pat-b");
  const a = await w.registry.loginCompany({ username: "ACME", password: A_PASSWORD });
  assert.deepEqual({ owner: a.owner, repo: a.repo, token: a.token }, { owner: "aka30art", repo: "YARDHUB-C-ACME", token: "pat-a" });
  await assert.rejects(w.registry.loginCompany({ username: "acme", password: B_PASSWORD }), /Company sign-in failed/, "wrong password");
  await assert.rejects(w.registry.loginCompany({ username: "nobody", password: A_PASSWORD }), /Company sign-in failed/);

  // Disabled company cannot sign in; re-enabled company can.
  const companies = await w.dev.listCompanies();
  const bravo = companies.find(c => c.username === "bravo");
  await w.dev.setCompanyStatus(bravo.id, "disabled");
  await assert.rejects(w.registry.loginCompany({ username: "bravo", password: B_PASSWORD }), /disabled/);
  await w.dev.setCompanyStatus(bravo.id, "active");
  assert.equal((await w.registry.loginCompany({ username: "bravo", password: B_PASSWORD })).repo, "YARDHUB-C-BRAVO");

  // Copying company A's ciphertext and hash onto company B's record does not unlock anything (AAD binding).
  const repo = w.gh.repos.get("aka30art/yardhub-platform");
  const doc = JSON.parse(w.gh.readFile(PLATFORM, COMPANIES_PATH));
  const recA = doc.companies.find(c => c.username === "acme"), recB = doc.companies.find(c => c.username === "bravo");
  recB.repositoryToken = recA.repositoryToken; recB.password = recA.password;
  const sha = JSON.parse(JSON.stringify((await (await w.gh.fetchImpl("https://api.github.com/repos/aka30art/" + PLATFORM + "/contents/" + COMPANIES_PATH, { headers: { Authorization: "Bearer registry-token" } })).json()))).sha;
  await w.gh.fetchImpl("https://api.github.com/repos/aka30art/" + PLATFORM + "/contents/" + COMPANIES_PATH, { method: "PUT", headers: { Authorization: "Bearer registry-token" }, body: JSON.stringify({ message: "tamper", sha, content: Buffer.from(JSON.stringify(doc)).toString("base64"), branch: "main" }) });
  assert.ok(repo);
  await assert.rejects(w.registry.loginCompany({ username: "bravo", password: A_PASSWORD }), /could not be unlocked/);
});

test("company A's token cannot read, write or list company B, and the session refuses B even if a token could", async () => {
  const w = await withDev();
  await addCompany(w, "Acme", "acme", A_PASSWORD, "pat-a");
  await addCompany(w, "Bravo", "bravo", B_PASSWORD, "pat-b");
  const bPaths = ["", "/contents/database/yardhub-primary/tables/downtime_central_bank.json?ref=main", "/git/trees/main", "/git/ref/heads/main"];
  for (const p of bPaths) {
    const r = await w.gh.fetchImpl("https://api.github.com/repos/aka30art/YARDHUB-C-BRAVO" + p, { headers: { Authorization: "Bearer pat-a" } });
    assert.equal(r.status, 404, "A reads B " + p);
  }
  const put = await w.gh.fetchImpl("https://api.github.com/repos/aka30art/YARDHUB-C-BRAVO/git/blobs", { method: "POST", headers: { Authorization: "Bearer pat-a" }, body: JSON.stringify({ content: "x", encoding: "utf-8" }) });
  assert.equal(put.status, 404, "A writes B");
  const list = await (await w.gh.fetchImpl("https://api.github.com/user/repos", { headers: { Authorization: "Bearer pat-a" } })).json();
  assert.deepEqual(list.filter(r => r.private).map(r => r.full_name), ["aka30art/YARDHUB-C-ACME"], "A lists only A");

  // Even with an over-broad token, a company session is pinned to its own repository.
  w.gh.addToken("pat-everything", { repos: "all", contents: "write" });
  const pinned = createRepositoryGuardedFetch({ owner: "aka30art", repo: "YARDHUB-C-ACME", fetchImpl: w.gh.fetchImpl });
  const before = w.gh.log.length;
  for (const url of [
    "https://api.github.com/repos/aka30art/YARDHUB-C-BRAVO",
    "https://api.github.com/repos/aka30art/YARDHUB-C-BRAVO/contents/database/yardhub-primary/tables/downtime_central_bank.json",
    "https://api.github.com/repos/aka30art/YARDHUB-C-ACME/../YARDHUB-C-BRAVO/git/trees/main",
    "https://api.github.com/repos/aka30art/YARDHUB-C-ACME%2F..%2FYARDHUB-C-BRAVO",
    "https://api.github.com/repos/aka30art/YARDHUB-C-ACMEX",
    "https://api.github.com/repos/aka30art/" + PLATFORM + "/contents/registry/companies.json",
    "https://api.github.com/user/repos",
    "https://api.github.com/search/code?q=yardhub",
    "https://example.com/repos/aka30art/YARDHUB-C-ACME"
  ]) {
    const r = await pinned(url, { headers: { Authorization: "Bearer pat-everything" } });
    assert.equal(r.status, 403, "pinned session refused " + url);
  }
  assert.equal(w.gh.log.length, before, "refused requests never reach GitHub");
  assert.equal((await pinned("https://api.github.com/repos/aka30art/YARDHUB-C-ACME", { headers: { Authorization: "Bearer pat-a" } })).status, 200);
  // A login whose token was swapped for a broad one is refused (isolation re-check at login).
  await assert.rejects(verifyCompanyTokenIsolation({ token: "pat-everything", owner: "aka30art", repo: "YARDHUB-C-ACME", platform: w.registry.platform, fetchImpl: w.gh.fetchImpl, requireWrite: false }), /can also open/);
});

test("DEV cannot open company data: no decrypt or open method, and DEV actions never read company contents", async () => {
  const w = await withDev();
  await addCompany(w, "Acme", "acme", A_PASSWORD, "pat-a");
  const methods = Object.keys(w.dev);
  assert.deepEqual(methods.sort(), ["active", "canCreateRepositories", "createCompanyRepository", "listCompanies", "logout", "platform", "registerCompany", "resetCompanyPassword", "setCompanyStatus", "username"].sort());
  const start = w.gh.log.length;
  const [acme] = await w.dev.listCompanies();
  assert.equal("repositoryToken" in acme || "password" in acme, false, "company list exposes no secrets");
  await w.dev.setCompanyStatus(acme.id, "disabled");
  await w.dev.setCompanyStatus(acme.id, "active");
  await assert.rejects(w.dev.resetCompanyPassword({ id: acme.id, newPassword: "new-company-password" }), /Paste the company's repository token/);
  await assert.rejects(w.dev.resetCompanyPassword({ id: acme.id, newPassword: "new-company-password", oldPassword: DEV_PASSWORD }), /could not be unlocked/, "the DEV password cannot decrypt a company token");
  await w.dev.resetCompanyPassword({ id: acme.id, newPassword: "new-company-password", companyToken: "pat-a" });
  const companyReads = w.gh.log.slice(start).filter(e => /YARDHUB-C-ACME\/(contents|git\/trees|git\/blobs\/|git\/ref)/i.test(e.path) && e.method === "GET");
  assert.deepEqual(companyReads, [], "DEV management never reads company operational files");
  await assert.rejects(w.registry.loginCompany({ username: "acme", password: A_PASSWORD }), /sign-in failed/);
  assert.equal((await w.registry.loginCompany({ username: "acme", password: "new-company-password" })).token, "pat-a");
});

test("protected repositories can never become company or platform stores", async () => {
  for (const name of ["DOWNTIME", "DowntimeUI", "YARDHUB", "YARDHUB-DATA"]) assert.equal(isProtectedRepository("aka30art", name), true, name);
  assert.equal(isProtectedRepository("aka30art", "YARDHUB-PLATFORM", { platform: { owner: "aka30art", repo: "YARDHUB-PLATFORM" } }), true);
  assert.throws(() => createPlatformRegistry({ owner: "aka30art", repo: "YARDHUB-DATA", readToken: "x" }), /cannot be an application/);
  const w = world();
  w.gh.addToken("pat-data", { repos: ["YARDHUB-DATA"], contents: "write" });
  await assert.rejects(verifyCompanyTokenIsolation({ token: "pat-data", owner: "aka30art", repo: "YARDHUB-DATA", platform: w.registry.platform, fetchImpl: w.gh.fetchImpl }), /protected/);
});

test("the shared GitHub connection helper also refuses YARDHUB, YARDHUB-DATA and the platform registry", () => {
  const storage = new Map();
  const store = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) };
  for (const repo of ["YARDHUB", "YARDHUB-DATA", "DOWNTIME", "DowntimeUI"]) {
    assert.throws(() => saveGitHubConnection({ owner: "aka30art", repo, branch: "main", token: "t" }, { storage: store }), /cannot be used/, repo);
  }
  protectGitHubRepository("aka30art", "YARDHUB-PLATFORM");
  assert.throws(() => saveGitHubConnection({ owner: "aka30art", repo: "YARDHUB-PLATFORM", branch: "main", token: "t" }, { storage: store }), /cannot be used/);
  clearGitHubConnection({ storage: store });
});

console.log("PASS: YARDHUB multi-company platform — DEV setup gate, encrypted tokens, AAD binding, isolation, pinning, disabled companies, no copying, DEV cannot open company data");
