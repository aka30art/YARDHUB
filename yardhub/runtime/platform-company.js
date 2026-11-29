// YARDHUB multi-company mode: company sign-in (company username + password), then the
// normal USER + PIN screen against that company's private repository only.
import { createPlatformRegistry } from "../../src/platform/platform-registry.js";
import { saveCompanySession, loadCompanySession, clearCompanySession } from "../../src/platform/platform-session.js";

const LAST_COMPANY_USER = "last-company-username";

function overlayCard() {
  return document.querySelector("#yardhub-github-connect-overlay .yardhub-github-connect-card");
}

function renderLoginCard() {
  const card = overlayCard();
  if (!card) return null;
  card.innerHTML = `
    <header class="yardhub-github-connect-brand" aria-label="WS PILOT — Worksite Pilot"><div class="yardhub-github-connect-wordmark"><img class="wspilot-logo wspilot-logo-compact" src="assets/brand/wspilot-logo-compact.svg" width="650" height="108" alt="WS PILOT"></div><p>WORKSITE PILOT</p></header>
    <div class="yardhub-github-connect-divider" aria-hidden="true"><span></span><i></i><span></span></div>
    <div class="yardhub-github-connect-kicker">COMPANY LOGIN</div>
    <h1 id="yardhub-company-login-title">Sign in to your company</h1>
    <p>Enter your <strong>company</strong> username and password. WS PILOT then opens only your company&rsquo;s own data, followed by the usual USER + PIN screen.</p>
    <form id="yardhub-github-connect-form" class="yardhub-company-login-form" autocomplete="on">
      <label>Company username<input name="companyUsername" autocomplete="username" required></label>
      <label>Company password<input name="companyPassword" type="password" autocomplete="current-password" required></label>
      <button type="submit">SIGN IN TO COMPANY</button>
    </form>
    <p class="yardhub-github-connect-status" data-yardhub-github-status>Waiting for company sign-in.</p>
    <p class="yardhub-github-connect-note">Each company has its own private data. Signing in to a different company on this device clears the previous company from this browser.</p>
    <p class="yardhub-platform-devlink"><a href="platform-admin.html">PLATFORM DEV ROOT &rarr;</a></p>`;
  const overlay = document.getElementById("yardhub-github-connect-overlay");
  if (overlay) overlay.setAttribute("aria-labelledby", "yardhub-company-login-title");
  return card.querySelector("form");
}

function setStatus(message, isError = false) {
  const node = document.querySelector("[data-yardhub-github-status]");
  if (node) { node.textContent = message; node.dataset.state = isError ? "error" : "info"; }
}

async function logoutCompany() {
  try { await clearCompanySession(); } catch { /* continue */ }
  try { window.YARDHUB_STORAGE_SCOPE?.purgeCompanies(); } catch { /* continue */ }
  try { await window.YARDHUB_GITHUB_RUNTIME?.dispose?.(); } catch { /* continue */ }
  location.replace("index.html");
}

function installCompanyControls(session) {
  window.YARDHUB_PLATFORM_LOGOUT = logoutCompany;
  const box = document.querySelector("#authGate .authbox");
  if (!box || document.getElementById("companyLogoutBtn")) return;
  const badge = document.createElement("div");
  badge.className = "yardhub-company-badge";
  badge.id = "yardhubCompanyBadge";
  badge.textContent = "COMPANY · " + session.name;
  const button = document.createElement("button");
  button.type = "button";
  button.id = "companyLogoutBtn";
  button.className = "quiet yardhub-company-logout";
  button.textContent = "LOG OUT COMPANY";
  button.addEventListener("click", () => { button.disabled = true; void logoutCompany(); });
  const divider = box.querySelector(".auth-divider");
  if (divider) divider.after(badge); else box.prepend(badge);
  const message = document.getElementById("authMsg");
  if (message) message.before(button); else box.appendChild(button);
}

export async function startCompanyMode({ config, nativeFetch, status, showOverlay, connectCompany }) {
  const registry = createPlatformRegistry({ owner: config.owner, repo: config.repo, branch: config.branch || "main", readToken: config.readToken, fetchImpl: nativeFetch });
  const isEntryPage = Boolean(document.getElementById("authGate") && document.getElementById("yardHub"));
  const scope = window.YARDHUB_STORAGE_SCOPE;

  const restored = await loadCompanySession().catch(() => null);
  if (restored) {
    const restoringForm = renderLoginCard();
    restoringForm?.querySelectorAll("input,button").forEach(node => { node.disabled = true; });
    try {
      status("Opening company · " + restored.name + "…");
      const confirmed = await registry.confirmCompanySession(restored);
      await connectCompany(confirmed);
      installCompanyControls(confirmed);
      return;
    } catch (error) {
      await clearCompanySession().catch(() => null);
      scope?.purgeCompanies();
      if (!isEntryPage) { location.replace("index.html"); return; }
      location.reload();
      return;
    }
  }
  if (scope?.activeCompany()) {
    // Marker without a usable session (for example the key expired): start clean.
    await clearCompanySession().catch(() => null);
    scope.purgeCompanies();
    location.replace(isEntryPage ? location.pathname : "index.html");
    return;
  }
  if (!isEntryPage) { location.replace("index.html"); return; }

  showOverlay();
  const form = renderLoginCard();
  if (!form) { try { window.YARDHUB_BOOT_REVEAL?.("company"); } catch { /* no boot gate */ } return; }
  const userField = form.querySelector('[name="companyUsername"]');
  const last = scope?.getBase(localStorage, LAST_COMPANY_USER);
  if (last && userField) userField.value = last;
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const data = new FormData(form);
    const username = String(data.get("companyUsername") || "").trim();
    const password = String(data.get("companyPassword") || "");
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    setStatus("Checking company sign-in…");
    try {
      const session = await registry.loginCompany({ username, password });
      setStatus("Opening " + session.name + "…");
      // Remove any other company's cached data from this browser, then reload into
      // this company's own storage scope (a reload also clears all in-memory state).
      scope?.purgeCompanies(session.companyId);
      await saveCompanySession(session);
      scope?.setBase(localStorage, LAST_COMPANY_USER, username);
      location.reload();
    } catch (error) {
      setStatus(error?.message || "Company sign-in failed.", true);
      const pw = form.querySelector('[name="companyPassword"]'); if (pw) pw.value = "";
      if (submit) submit.disabled = false;
    }
  });
  setStatus("Waiting for company sign-in.");
  // Company sign-in is the screen this browser actually needs: show it now (nothing before it).
  try { window.YARDHUB_BOOT_REVEAL?.("company"); } catch { /* page without the boot gate */ }
}
