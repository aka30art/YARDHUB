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

function show(view, title) {
  for (const id of ["viewDisabled", "viewSetup", "viewLogin", "viewHome"]) $(id).hidden = id !== view;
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
  const rows = $("companyRows");
  rows.replaceChildren();
  let companies = [];
  try { companies = await dev.listCompanies(); }
  catch (error) { message("listMessage", error?.message || "Companies could not be loaded.", "error"); }
  $("companyEmpty").hidden = companies.length > 0;
  $("companyTable").hidden = companies.length === 0;
  for (const company of companies) {
    const tr = document.createElement("tr");
    tr.dataset.companyId = company.id;
    const cell = (text, className) => { const td = document.createElement("td"); if (className) td.className = className; td.textContent = text; return td; };
    const statusCell = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = "yardhub-platform-status " + company.status;
    pill.textContent = company.status.toUpperCase();
    statusCell.appendChild(pill);
    const actions = document.createElement("td");
    const wrap = document.createElement("div"); wrap.className = "actions";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "yardhub-platform-button small " + (company.status === "active" ? "danger" : "secondary");
    toggle.textContent = company.status === "active" ? "DISABLE" : "ENABLE";
    toggle.addEventListener("click", async () => {
      toggle.disabled = true;
      try { await dev.setCompanyStatus(company.id, company.status === "active" ? "disabled" : "active"); message("listMessage", company.name + " is now " + (company.status === "active" ? "disabled" : "active") + ".", "ok"); }
      catch (error) { message("listMessage", error?.message || "Status change failed.", "error"); }
      await renderCompanies();
    });
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "yardhub-platform-button small secondary";
    reset.textContent = "RESET PASSWORD";
    reset.addEventListener("click", () => { resetTarget = company; $("resetName").textContent = company.name; $("resetForm").hidden = false; field($("resetForm"), "newPassword").focus(); });
    wrap.append(toggle, reset);
    actions.appendChild(wrap);
    tr.append(cell(company.name), cell(company.username), cell(company.owner + "/" + company.repo, "yardhub-platform-repo"), statusCell, actions);
    rows.appendChild(tr);
  }
}

$("resetCancel").addEventListener("click", () => { $("resetForm").reset(); $("resetForm").hidden = true; resetTarget = null; });
$("resetForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  busy(form, true); message("listMessage", "Verifying the company token and saving the new password…");
  try {
    await dev.resetCompanyPassword({ id: resetTarget.id, ...values });
    form.reset(); form.hidden = true;
    message("listMessage", "Password reset for " + resetTarget.name + ".", "ok");
    resetTarget = null;
  } catch (error) { message("listMessage", error?.message || "Password reset failed.", "error"); }
  finally { busy(form, false); field(form, "companyToken").value = ""; }
});

$("logoutBtn").addEventListener("click", () => {
  dev?.logout(); dev = null;
  location.replace("platform-admin.html");
});
window.addEventListener("pagehide", () => { dev?.logout(); });

start();
