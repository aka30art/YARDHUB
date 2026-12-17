// YARDHUB platform DEV ROOT screens. The DEV token(s) are decrypted into this page's
// memory only and are gone on reload or LOG OUT. Nothing here opens company data.
import { YARDHUB_PLATFORM_CONFIG } from "./platform-config.js";
import { createPlatformRegistry, companySlug, companyRepositoryName } from "../../src/platform/platform-registry.js";

const $ = id => document.getElementById(id);
const nativeFetch = window.fetch.bind(window);
const config = YARDHUB_PLATFORM_CONFIG && YARDHUB_PLATFORM_CONFIG.enabled === true ? YARDHUB_PLATFORM_CONFIG : null;
let registry = null;
let dev = null;
let resetTarget = null;
let createdRepository = null;
let companiesCache = [];
let currentCompany = null;
const PLATFORM_MODULES = [
  { key: "GATELOG", label: "GATELOG", note: "Customer & site entry management" },
  { key: "DOWNTIME", label: "DOWNTIME", note: "Plant downtime & operations" },
  { key: "DAILY", label: "DAILY", note: "Inspections & compliance — not built yet" },
  { key: "R&M", label: "R&M", note: "Repairs & maintenance" },
  { key: "BULLETIN", label: "BULLETIN BOARD", note: "Ideas, reminders, messages and purchase requests" },
  { key: "SKIPS", label: "SKIP MANAGEMENT", note: "Skip register — containers, sizes and hire status" },
  { key: "BOOKING", label: "BOOKING", note: "Skip hire bookings — customers, dates and collection" },
  { key: "VEHICLES", label: "VEHICLE MANAGEMENT", note: "Vehicle register — assignments, inspections, documentation and mileage" },
  { key: "STAFF", label: "STAFF MANAGEMENT", note: "People, accounts and access — always on" }
];

function show(view, title) {
  for (const id of ["viewDisabled", "viewSetup", "viewLogin", "viewHome", "viewCompany"]) $(id).hidden = id !== view;
  $("platformTitle").textContent = title;
}
function message(id, text, state = "info") { const node = $(id); node.textContent = text; node.dataset.state = state; }
const field = (form, name) => form.querySelector('[name="' + name + '"]');
function busy(form, value) { form.querySelectorAll("button,input").forEach(node => { node.disabled = value; }); }

async function start() {
  if (!config) { show("viewDisabled", "Multi-company mode is off"); return; }
  registry = createPlatformRegistry({ owner: config.owner, repo: config.repo, branch: config.branch || "main", readToken: config.readToken, fetchImpl: nativeFetch });
  $("setupRegistryName").textContent = config.owner + "/" + config.repo;
  try {
    const state = await registry.status();
    if (state.devRootExists) show("viewLogin", "DEV ROOT sign-in");
    else show("viewSetup", "Set up DEV ROOT");
  } catch (error) {
    show("viewLogin", "DEV ROOT sign-in");
    message("loginMessage", error?.message || "The platform registry could not be read.", "error");
  }
}

$("setupForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  busy(form, true); message("setupMessage", "Verifying the registry token and saving DEV ROOT…");
  try {
    await registry.setupDevRoot(values);
    form.reset();
    show("viewLogin", "DEV ROOT sign-in");
    message("loginMessage", "DEV ROOT is set up. Sign in with your new password.", "ok");
  } catch (error) {
    message("setupMessage", error?.message || "DEV ROOT setup failed.", "error");
    if (error?.code === "YARDHUB_DEV_EXISTS") show("viewLogin", "DEV ROOT sign-in");
  } finally {
    busy(form, false); field(form, "registryToken").value = ""; field(form, "creatorToken").value = "";
  }
});

$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  busy(form, true); message("loginMessage", "Signing in…");
  try {
    dev = await registry.loginDev(values);
    form.reset(); message("loginMessage", "");
    await openHome();
  } catch (error) {
    message("loginMessage", error?.message || "DEV sign-in failed.", "error");
    field(form, "password").value = ""; field(form, "pin").value = "";
  } finally { busy(form, false); }
});

async function openHome() {
  show("viewHome", "Manage companies");
  $("homeUser").textContent = dev.username;
  $("homeRegistry").textContent = config.owner + "/" + config.repo;
  $("createRepoBtn").hidden = !dev.canCreateRepositories;
  updateRepoName();
  await renderCompanies();
}

function updateRepoName() {
  const name = field($("createForm"), "name").value;
  const slug = companySlug(name);
  $("createRepoName").textContent = slug.length >= 2 ? config.owner + "/" + companyRepositoryName(slug) : "—";
  if (!dev?.canCreateRepositories) {
    $("createRepoName").textContent += slug.length >= 2 ? "  ·  create this private repository on GitHub (tick “Add a README”), then continue" : "";
  }
}
field($("createForm"), "name").addEventListener("input", () => { createdRepository = null; updateRepoName(); });

$("createRepoBtn").addEventListener("click", async () => {
  const form = $("createForm");
  const values = Object.fromEntries(new FormData(form));
  busy(form, true); message("createMessage", "Creating the private repository…");
  try {
    createdRepository = await dev.createCompanyRepository({ name: values.name, username: values.username });
    message("createMessage", "Created private repository " + createdRepository.owner + "/" + createdRepository.repo + ". Now create its fine-grained token and paste it below.", "ok");
  } catch (error) { message("createMessage", error?.message || "Repository creation failed.", "error"); }
  finally { busy(form, false); }
});

$("createForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  busy(form, true); message("createMessage", "Checking the token opens only this company’s repository, then preparing the empty WS PILOT structure…");
  try {
    const company = await dev.registerCompany(values);
    form.reset(); createdRepository = null; updateRepoName();
    message("createMessage", "Company " + company.name + " is ready. Company login: " + company.username + ".", "ok");
    await renderCompanies();
  } catch (error) { message("createMessage", error?.message || "Company could not be saved.", "error"); }
  finally { busy(form, false); field(form, "companyToken").value = ""; }
});

async function renderCompanies() {
  const grid = $("companyTiles");
  grid.replaceChildren();
  let companies = [];
  try { companies = await dev.listCompanies(); }
  catch (error) { message("listMessage", error?.message || "Companies could not be loaded.", "error"); }
  companiesCache = companies;
  $("companyEmpty").hidden = companies.length > 0;
  const createTile = document.createElement("button");
  createTile.type = "button";
  createTile.className = "yardhub-platform-tile create";
  createTile.innerHTML = "<strong>＋ CREATE COMPANY</strong><small>Open the create company form</small>";
  createTile.addEventListener("click", () => { $("createSection").scrollIntoView({ behavior: "smooth" }); field($("createForm"), "name").focus(); });
  grid.appendChild(createTile);
  for (const company of companies) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "yardhub-platform-tile";
    tile.dataset.companyId = company.id;
    const name = document.createElement("strong"); name.textContent = company.name;
    const login = document.createElement("small"); login.textContent = "LOGIN · " + company.username;
    const repo = document.createElement("small"); repo.className = "yardhub-platform-repo"; repo.textContent = company.owner + "/" + company.repo;
    const pill = document.createElement("span");
    pill.className = "yardhub-platform-status " + company.status;
    pill.textContent = company.status.toUpperCase();
    const modules = document.createElement("span");
    modules.className = "yardhub-platform-modules";
    const off = Array.isArray(company.disabledModules) ? company.disabledModules : [];
    modules.textContent = off.length ? "MODULES OFF · " + off.join(" · ") : "ALL MODULES ON";
    tile.append(name, login, repo, pill, modules);
    tile.addEventListener("click", () => openCompany(company.id));
    grid.appendChild(tile);
  }
}

function openCompany(id) {
  const company = companiesCache.find(c => c.id === id);
  if (!company) { renderCompanies(); return; }
  currentCompany = company;
  resetTarget = company;
  $("companySubTitle").textContent = company.name;
  $("companyDetailLogin").textContent = company.username;
  $("companyDetailRepo").textContent = company.owner + "/" + company.repo;
  const status = $("companyDetailStatus");
  status.className = "yardhub-platform-status " + company.status;
  status.textContent = company.status.toUpperCase();
  $("companyDetailCreated").textContent = company.createdAt ? new Date(company.createdAt).toLocaleDateString("en-GB") : "—";
  $("resetName").textContent = company.name;
  $("resetForm").hidden = true;
  $("removeForm").hidden = true;
  $("removeCompanyName").textContent = company.name.toUpperCase();
  message("companyMessage", "");
  renderCompanyModules();
  renderCompanyToggle();
  show("viewCompany", "Company · " + company.name);
}

function renderCompanyToggle() {
  const button = $("companyToggleBtn");
  if (!currentCompany) return;
  const active = currentCompany.status === "active";
  button.textContent = active ? "DISABLE COMPANY" : "ENABLE COMPANY";
  button.className = "yardhub-platform-button " + (active ? "danger" : "");
}

function renderCompanyModules() {
  const host = $("companyModules");
  host.replaceChildren();
  if (!currentCompany) return;
  const off = new Set(Array.isArray(currentCompany.disabledModules) ? currentCompany.disabledModules : []);
  for (const module of PLATFORM_MODULES) {
    const row = document.createElement("div");
    row.className = "yardhub-platform-module-row";
    const copy = document.createElement("div");
    const label = document.createElement("strong"); label.textContent = module.label;
    const note = document.createElement("small"); note.textContent = module.note;
    copy.append(label, note);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "yardhub-platform-button small " + (module.key === "STAFF" || off.has(module.key) ? "secondary" : "apex-reversible");
    if (module.key === "STAFF") {
      toggle.textContent = "Always on";toggle.setAttribute("aria-pressed","true");
      toggle.disabled = true;
      toggle.title = "STAFF MANAGEMENT cannot be disabled — it is needed to administer the company.";
    } else {
      const isOff = off.has(module.key);
      toggle.textContent = isOff ? "Turn on" : "Turn off";
      toggle.setAttribute("aria-pressed", String(!isOff));
      toggle.setAttribute("aria-label", (isOff ? "Turn on " : "Turn off ") + module.label + " (currently " + (isOff ? "off" : "on") + ")");
      note.textContent = module.note + " Currently " + (isOff ? "off." : "on.");
      toggle.addEventListener("click", async () => {
        if (!isOff && window.yardhubConfirm && !(await window.yardhubConfirm({title:"Turn off " + module.label + "?",body:module.label + " will be hidden for " + currentCompany.name + " at their next sign-in. You can turn it back on here.",confirmLabel:"TURN OFF",danger:true}))) return;
        toggle.disabled = true;
        const next = off.has(module.key) ? [...off].filter(k => k !== module.key) : [...off, module.key];
        try {
          const updated = await dev.setCompanyModules(currentCompany.id, next);
          currentCompany = { ...currentCompany, disabledModules: updated.disabledModules };
          companiesCache = companiesCache.map(c => c.id === currentCompany.id ? currentCompany : c);
          message("companyMessage", module.label + " is now " + (off.has(module.key) ? "enabled" : "disabled") + " for " + currentCompany.name + ". It takes effect on the company's next sign-in.", "ok");
        } catch (error) { message("companyMessage", error?.message || "Module change failed.", "error"); }
        renderCompanyModules();
        renderCompanies();
      });
    }
    row.append(copy, toggle);
    host.appendChild(row);
  }
}

$("companyBackBtn").addEventListener("click", async () => { currentCompany = null; await openHome(); });
$("companyLogoutBtn").addEventListener("click", () => {
  dev?.logout(); dev = null;
  location.replace("platform-admin.html");
});
$("companyToggleBtn").addEventListener("click", async () => {
  if (!currentCompany) return;
  const button = $("companyToggleBtn");
  const next = currentCompany.status === "active" ? "disabled" : "active";
  button.disabled = true;
  try {
    const updated = await dev.setCompanyStatus(currentCompany.id, next);
    currentCompany = { ...currentCompany, status: updated.status };
    companiesCache = companiesCache.map(c => c.id === currentCompany.id ? currentCompany : c);
    message("companyMessage", currentCompany.name + " is now " + next + ". " + (next === "disabled" ? "It cannot sign in. Users already signed in stay signed in until they log out." : "It can sign in again."), "ok");
    openCompany(currentCompany.id);
    renderCompanies();
  } catch (error) { message("companyMessage", error?.message || "Status change failed.", "error"); }
  finally { button.disabled = false; }
});
$("resetShowBtn").addEventListener("click", () => { $("resetForm").hidden = false; field($("resetForm"), "newPassword").focus(); });
$("resetCancel").addEventListener("click", () => { $("resetForm").reset(); $("resetForm").hidden = true; });
$("resetForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  busy(form, true); message("companyMessage", "Verifying the company token and saving the new password…");
  try {
    await dev.resetCompanyPassword({ id: resetTarget.id, ...values });
    form.reset(); form.hidden = true;
    message("companyMessage", "Password reset for " + resetTarget.name + ".", "ok");
  } catch (error) { message("companyMessage", error?.message || "Password reset failed.", "error"); }
  finally { busy(form, false); field(form, "companyToken").value = ""; }
});
$("companyRemoveBtn").addEventListener("click", () => { $("removeForm").hidden = false; field($("removeForm"), "confirmName").focus(); });
$("removeCancel").addEventListener("click", () => { $("removeForm").reset(); $("removeForm").hidden = true; });
$("removeForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  message("companyMessage", "Removing " + currentCompany.name + "…");
  try {
    const removed = await dev.removeCompany(currentCompany.id, values.confirmName);
    form.reset(); form.hidden = true;
    currentCompany = null;
    await openHome();
    message("listMessage", removed.name + " was removed straight away and can no longer sign in. Its data repository " + removed.owner + "/" + removed.repo + " was NOT deleted — delete or archive it manually on GitHub if the data should go too.", "ok");
  } catch (error) { message("companyMessage", error?.message || "Company could not be removed.", "error"); }
  finally { button.disabled = false; }
});

$("logoutBtn").addEventListener("click", () => {
  dev?.logout(); dev = null;
  location.replace("platform-admin.html");
});
window.addEventListener("pagehide", () => { dev?.logout(); });

start();
