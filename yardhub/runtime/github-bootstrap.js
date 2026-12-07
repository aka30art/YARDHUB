import { createGitHubDataStore, fetchWithRequestTimeout, GITHUB_STILL_CONNECTING_MESSAGE, GITHUB_STILL_CONNECTING_MS } from "../../src/infrastructure/github-data-store.js";
import { installGitHubEdgeRuntime } from "./github-edge-runtime.js";
import { YARDHUB_PLATFORM_CONFIG } from "./platform-config.js";
import { createRepositoryGuardedFetch, isProtectedRepository } from "../../src/platform/platform-guard.js";

const STORAGE_KEY="yardhub:github-data-connection:v1";
// R&M shown inside WS PILOT uses the hub page's connection (repair-maintenance-embed.js): no second connect.
const embeddedInHub=window.__YARDHUB_RM_EMBEDDED__===true;
const nativeFetch=window.fetch.bind(window);
const overlay=document.getElementById("yardhub-github-connect-overlay");
const form=document.getElementById("yardhub-github-connect-form");
// Looked up on each call: the multi-company sign-in card replaces the overlay content.
const statusNodeNow=()=>document.getElementById("yardhub-github-connect-overlay")?.querySelector("[data-yardhub-github-status]");
let activeRuntime=null;
let activeStore=null;
// Counts connect attempts: the still-connecting timer below only ever
// writes while its own attempt is still the live one.
let connectAttemptId=0;
// Round-2 fix — in-app version marker: the Pages build injects one ?v=
// token per deploy into this module's own URL (see
// scripts/build-yardhub-pages-site.mjs). Show it under the sign-in status
// line so old vs new code is answerable from a screenshot. Empty when the
// module was served without a token (local source tree, or an old cached
// entry page): the token shown is always the bootstrap file actually
// running, which is the point of the marker.
const buildVersionToken=(()=>{try{return new URL(import.meta.url).searchParams.get("v")||""}catch{return ""}})();
if(buildVersionToken){
  const marker=document.getElementById("yardhubVersion");
  if(marker)marker.textContent="Version "+buildVersionToken;
}
// Round-2 fix — post-connect USER-list watchdog: if the USER list is still
// empty a few seconds after connect() succeeds, the PIN screen would
// otherwise sit silent forever (the github-connected handler never ran in
// the reported case, for no provable reason). Say so plainly instead.
// The watchdog fires only when nothing after connect() has written to
// #authMsg: the USER load writes there synchronously before its first
// await, so a load that started, finished (even with zero users), or
// failed on its own is never talked over. It also never fires once the
// user has signed in (the PIN screen is hidden) or once users appear.
const YARDHUB_USER_LIST_WATCHDOG_MS=5000;
const YARDHUB_USER_LIST_WATCHDOG_MESSAGE="USER list did not load. Tap RESET LOGIN FORM, or close and reopen the tab.";
function armUserListWatchdog(expectedStatus){
  setTimeout(()=>{
    try{
      if(window.YARDHUB_GITHUB_CONNECTED!==true)return;
      const gate=document.getElementById("authGate");
      if(gate&&(gate.hidden||gate.style.display==="none"))return;
      const select=document.getElementById("centralUsername");
      if(!select)return;
      if(Array.from(select.options||[]).some(option=>option.value))return;
      const auth=document.getElementById("authMsg");
      if(!auth||auth.textContent!==expectedStatus)return;
      auth.textContent=YARDHUB_USER_LIST_WATCHDOG_MESSAGE;
    }catch{}
  },YARDHUB_USER_LIST_WATCHDOG_MS);
}
// Multi-company (platform) mode is OFF unless the Pages build injected a configuration.
const platformConfig=YARDHUB_PLATFORM_CONFIG&&YARDHUB_PLATFORM_CONFIG.enabled===true?YARDHUB_PLATFORM_CONFIG:null;

function status(message,isError=false){
  const statusNode=statusNodeNow();
  if(statusNode){statusNode.textContent=message;statusNode.dataset.state=isError?"error":"info";}
  // Round-2 fix: mirror to #authMsg unconditionally. The old !overlay.hidden
  // guard meant the final "Signed in…" message, written after hideOverlay(),
  // never reached the PIN screen, so #authMsg kept the stale "Preparing…"
  // text forever after a successful connect. Writing here while the overlay
  // is up is harmless: #authMsg sits behind the overlay until it hides.
  const auth=document.getElementById("authMsg");
  if(auth)auth.textContent=message;
}
const reveal=reason=>{try{window.YARDHUB_BOOT_REVEAL?.(reason)}catch{}};
// A successful Contents-write probe is remembered for this browser tab only (sessionStorage,
// keyed by repository and a SHA-256 fingerprint of the token, never the token itself), so a
// reload in the same tab does not POST a probe blob again. A new tab, token or repository
// always runs the full check.
const WRITE_PROBE_KEY="yardhub:github-write-verified:v1";
async function writeProbeFingerprint(connection){
  try{
    const bytes=new TextEncoder().encode(connection.owner.toLowerCase()+"/"+connection.repo.toLowerCase()+"\n"+connection.token);
    const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
    return Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
  }catch{return null}
}
async function writeProbeRemembered(connection){
  const print=await writeProbeFingerprint(connection);
  try{return Boolean(print)&&sessionStorage.getItem(WRITE_PROBE_KEY)===print}catch{return false}
}
async function rememberWriteProbe(connection){
  const print=await writeProbeFingerprint(connection);
  try{if(print)sessionStorage.setItem(WRITE_PROBE_KEY,print)}catch{}
}
function readSaved(){
  try{
    const value=JSON.parse(localStorage.getItem(STORAGE_KEY)||"null");
    if(value&&typeof value.owner==="string"&&typeof value.repo==="string"&&typeof value.token==="string")return value;
  }catch{}
  return null;
}
function saveConnection(value){
  localStorage.setItem(STORAGE_KEY,JSON.stringify(value));
}
function showOverlay(){
  if(overlay)overlay.hidden=false;
  document.body.classList.add("yardhub-github-locked");
}
function hideOverlay(){
  if(overlay)overlay.hidden=true;
  document.body.classList.remove("yardhub-github-locked");
}
function setEndpoints(){
  const base="https://github-native.invalid/functions/v1/";
  window.DOWNTIME_CENTRAL_API=base+"central-bank";
  window.CENTRAL_CONFIG_ADMIN_API=base+"central-config-admin";
  window.GATELOG_API=base+"gatelog-api";
  window.PHOTO_EVIDENCE_API=base+"photo-evidence";
  window.REPAIR_MAINTENANCE_API=base+"repair-maintenance-api";
  window.SPECTATOR_READ_API=base+"spectator-read";
  window.YARD_HUB_SETTINGS_API=base+"yard-hub-settings-api";
}
async function verifyPrivateRepository(connection,fetchImpl=nativeFetch){
  const response=await fetchWithRequestTimeout(fetchImpl,"https://api.github.com/repos/"+encodeURIComponent(connection.owner)+"/"+encodeURIComponent(connection.repo),{
    headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+connection.token,"X-GitHub-Api-Version":"2022-11-28"}
  });
  let metadata={};try{metadata=await response.json()}catch{}
  if(!response.ok){const error=new Error(metadata.message||"GitHub could not open the configured data repository.");error.status=response.status;throw error}
  if(metadata.private!==true){const error=new Error("The WS PILOT operational data repository must be private.");error.status=403;throw error}
  if(metadata.archived===true){const error=new Error("The WS PILOT operational data repository is archived and cannot be changed.");error.status=403;throw error}
  if(metadata.permissions?.push!==true){const error=new Error("The GitHub token must have read and write (Contents) access to the private WS PILOT data repository.");error.status=403;throw error}
  return metadata;
}
async function verifyRepositoryWriteAccess(connection,fetchImpl=nativeFetch){
  // POST /git/blobs is permission-gated by the token's Contents: write scope.
  // It creates an unreferenced Git object only; no branch, ref or operational record changes.
  const response=await fetchWithRequestTimeout(fetchImpl,"https://api.github.com/repos/"+encodeURIComponent(connection.owner)+"/"+encodeURIComponent(connection.repo)+"/git/blobs",{
    method:"POST",
    headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+connection.token,"X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},
    body:JSON.stringify({content:"YARDHUB direct repository Contents write capability probe v1",encoding:"utf-8"})
  });
  let result={};try{result=await response.json()}catch{}
  if(!response.ok){
    const error=new Error(result.message||"The GitHub token must grant Contents: read and write on this private WS PILOT repository.");
    error.status=response.status;
    error.code="YARDHUB_CONTENTS_WRITE_NOT_VERIFIED";
    throw error;
  }
  if(typeof result.sha!=="string"||!result.sha){
    const error=new Error("GitHub did not confirm the WS PILOT Contents write capability.");
    error.status=502;
    error.code="YARDHUB_CONTENTS_WRITE_NOT_VERIFIED";
    throw error;
  }
  return result.sha;
}
// The connect overlay has no timeout of its own: if GitHub stops answering,
// the last status used to stay frozen forever. After ~15 s this attempt says
// it is still trying (no auto-reload: retrying on a stalled network can loop
// the same hang). The timer only writes while this attempt is still the live
// one and the connection has not succeeded; the finally clears it on every
// exit, so a finished or failed attempt is never overwritten by a stale timer.
async function connect(connection,options={}){
  const attemptId=++connectAttemptId;
  const stillConnectingTimer=setTimeout(()=>{
    if(attemptId===connectAttemptId&&!window.YARDHUB_GITHUB_CONNECTED)status(GITHUB_STILL_CONNECTING_MESSAGE);
  },GITHUB_STILL_CONNECTING_MS);
  try{
    return await connectInner(connection,options);
  }finally{
    clearTimeout(stillConnectingTimer);
  }
}
async function connectInner(connection,{company=null}={}){
  if(!connection||!connection.owner||!connection.repo||!connection.token)throw new Error("Enter the private data repository and its fine-grained token.");
  if(platformConfig&&isProtectedRepository(connection.owner,connection.repo,{platform:platformConfig}))throw new Error("The platform registry and application repositories cannot be used for operational data.");
  // A company session may only ever talk to its own repository (enforced on every request).
  const repoFetch=company?createRepositoryGuardedFetch({owner:connection.owner,repo:connection.repo,fetchImpl:nativeFetch}):nativeFetch;
  const forbidden=(connection.owner+"/"+connection.repo).toLowerCase();
  if(forbidden==="aka30art/downtime"||forbidden==="aka30art/downtimeui"||forbidden==="aka30art/yardhub")throw new Error("Application source repositories (DOWNTIME, DowntimeUI and the WS PILOT source) cannot be used for operational data.");
  // YARDHUB-DATA holds the DowntimeUI preview lab's data. YARDHUB never reads or transfers it.
  if(forbidden==="aka30art/yardhub-data")throw new Error("YARDHUB-DATA belongs to the DowntimeUI preview and already contains its data. Create a new, empty private repository for WS PILOT (for example APP-DATA).");
  connection.branch=String(connection.branch||"").trim();
  let store=null,offline=false;
  try{
    status("Checking private GitHub repository access…");
    // The repository check and the Contents-write probe are independent requests: run them
    // together. Errors keep their order (repository access first, then write permission).
    const probe=(async()=>{
      if(await writeProbeRemembered(connection))return true;
      await verifyRepositoryWriteAccess(connection,repoFetch);
      await rememberWriteProbe(connection);
      return true;
    })();
    const [repoCheck,writeCheck]=await Promise.allSettled([verifyPrivateRepository(connection,repoFetch),probe]);
    if(repoCheck.status==="rejected")throw repoCheck.reason;
    const metadata=repoCheck.value;
    connection.branch=connection.branch||metadata.default_branch||"main";
    status("Verifying GitHub Contents write permission…");
    if(writeCheck.status==="rejected")throw writeCheck.reason;
    connection.writeAccessVerified=true;
    status("Preparing the empty WS PILOT data structure…");
    store=createGitHubDataStore({
      owner:connection.owner,repo:connection.repo,branch:connection.branch,
      token:connection.token,systemId:"YARDHUB-PRIMARY",fetchImpl:repoFetch,
      // Reuse the branch HEAD the 0.5 s automatic check (or this device's own commit) just saw,
      // so one screen's burst of reads shares one database snapshot instead of re-reading GitHub.
      headReuseMs:1000
    });
  }catch(error){
    const networkUnavailable=!Number.isInteger(error?.status)||error.status===0||error.status>=500;
    if(!networkUnavailable||company)throw error;
    if(connection.writeAccessVerified!==true){
      throw new Error("This device has no saved proof of Contents: write access for this repository. Connect successfully while online before using cached offline mode.");
    }
    connection.branch=connection.branch||"main";
    store=createGitHubDataStore({
      owner:connection.owner,repo:connection.repo,branch:connection.branch,
      token:connection.token,systemId:"YARDHUB-PRIMARY",fetchImpl:nativeFetch
    });
    status("GitHub is unavailable. Checking this device's last cached WS PILOT data…");
    const cached=await store.readDatabase();
    if(cached&&cached.offline!==true&&cached.manifest&&cached.tables){
      // The live read just succeeded, so the earlier check failure was transient:
      // re-run the repository and write checks once instead of branding this session offline.
      await verifyPrivateRepository(connection,repoFetch);
      await verifyRepositoryWriteAccess(connection,repoFetch);
      connection.writeAccessVerified=true;
    }else if(!cached?.offline||!cached.manifest||!cached.tables)throw new Error("GitHub is offline and this device has no previously loaded WS PILOT data. Reconnect to load the shared repository.");
    else offline=true;
  }
  // A failure after the repository checks (edge runtime install, service
  // imports, DowntimeCentral setup) used to rely on the caller to show it —
  // and the restored-company path clears the session and reloads instead,
  // so the user never saw the reason. Write the real message into the
  // status first, then rethrow, so the frozen "Preparing…" text can never
  // be the last thing the user sees, on any caller path.
  try{
    // Company repositories created by the platform DEV ROOT name their own first OWNER
    // (no automatic in-company DEV account). Single-company installs are unchanged.
    globalThis.__YARDHUB_FIRST_OWNER_MODE__=company?"company":null;
    const runtime=await installGitHubEdgeRuntime({
      store,fetchImpl:nativeFetch,offline,
      env:{DOWNTIME_CANONICAL_AUTH_READY:"true",DOWNTIME_IDENTITY_FINGERPRINT_SECRET:connection.token,...(company?{YARDHUB_FIRST_OWNER_MODE:"company"}:{})}
    });
    activeStore=store;activeRuntime=runtime;
    // Publish connection state before any session-resume callback can run.
    window.YARDHUB_GITHUB_STORE=store;
    window.YARDHUB_GITHUB_RUNTIME=runtime;
    window.YARDHUB_GITHUB_CONNECTED=true;
    window.YARDHUB_GITHUB_OFFLINE=Boolean(offline);
    window.YARDHUB_ACTIVE_COMPANY=company?Object.freeze({id:company.id,name:company.name,disabledModules:Array.isArray(company.disabledModules)?[...company.disabledModules]:[]}):null;
    await window.DowntimeCentral.configureGitHubRuntime(runtime);
    setEndpoints();
    // Company tokens are never saved in plaintext browser storage (see platform-session.js).
    if(!offline&&!company)saveConnection(connection);
    hideOverlay();
    let signedInMessage=null;
    if(offline)status("OFFLINE MODE · previously loaded shared data only · saves are not sent to GitHub");
    else if(company){signedInMessage="Signed in to company · "+company.name;status(signedInMessage);}
    else{signedInMessage="Connected to private GitHub data repository · "+connection.owner+"/"+connection.repo;status(signedInMessage);}
    window.dispatchEvent(new Event(offline?"yardhub:github-offline":"yardhub:github-connected"));
    // Arm after the event: the post-connect handler is expected to start
    // the USER load (which writes to #authMsg first). If nothing does,
    // the watchdog says so instead of leaving a silent empty screen.
    if(!offline&&signedInMessage)armUserListWatchdog(signedInMessage);
    return {store,runtime,offline};
  }catch(error){
    status(error?.message||"GitHub connection failed.",true);
    throw error;
  }
}
function valuesFromForm(){
  const data=new FormData(form);
  return {
    owner:String(data.get("owner")||"").trim(),
    repo:String(data.get("repo")||"").trim(),
    branch:String(data.get("branch")||"").trim(),
    token:String(data.get("token")||"").trim()
  };
}
async function connectFromForm(){
  const connection=valuesFromForm();
  const submit=form?.querySelector('[type="submit"]');
  if(submit)submit.disabled=true;
  try{
    await connect(connection);
    if(form){const token=form.querySelector('[name="token"]');if(token)token.value="";}
  }catch(error){
    window.YARDHUB_GITHUB_CONNECTED=false;
    status(error?.message||"GitHub connection failed.",true);
  }finally{if(submit)submit.disabled=false}
}
form?.addEventListener("submit",event=>{event.preventDefault();void connectFromForm()});
const scopeApi=window.YARDHUB_STORAGE_SCOPE;
if(!embeddedInHub&&!platformConfig&&scopeApi?.activeCompany?.()){
  // Platform mode was switched off: drop the tab's company scope and start normally.
  scopeApi.clearActiveCompany();scopeApi.purgeCompanies();location.reload();
}
const saved=embeddedInHub?null:readSaved();
if(embeddedInHub){
  hideOverlay();
  window.dispatchEvent(new Event(window.YARDHUB_GITHUB_OFFLINE?"yardhub:github-offline":"yardhub:github-connected"));
}else if(saved){
  // An existing single-company connection keeps working even when platform mode is
  // enabled later, until this browser disconnects it.
  showOverlay();
  if(form){
    for(const [name,value] of Object.entries({owner:saved.owner,repo:saved.repo,branch:saved.branch||"main"})){
      const field=form.querySelector('[name="'+name+'"]');if(field)field.value=value;
    }
  }
  connect(saved).catch(error=>{
    window.YARDHUB_GITHUB_CONNECTED=false;
    reveal("connect-error");
    status((error?.message||"Saved GitHub connection could not be restored.")+" Re-enter the repository token to reconnect.",true);
    const token=form?.querySelector('[name="token"]');if(token)token.focus();
  });
}else if(platformConfig){
  showOverlay();
  status("Loading company sign-in…");
  import("./platform-company.js").then(module=>module.startCompanyMode({
    config:platformConfig,nativeFetch,status,showOverlay,hideOverlay,
    connectCompany:session=>connect({owner:session.owner,repo:session.repo,branch:session.branch,token:session.token},{company:{id:session.companyId,name:session.name,disabledModules:session.disabledModules}})
  })).catch(error=>{status(error?.message||"Company sign-in could not start.",true);reveal("company-error")});
}else{
  showOverlay();
  status("Connect your private WS PILOT data repository using its fine-grained token.");
  reveal("connect");
}
if(!embeddedInHub)window.YARDHUB_GITHUB_READY=()=>Boolean(window.YARDHUB_GITHUB_CONNECTED);
if(!embeddedInHub)window.YARDHUB_GITHUB_REFRESH=async()=>{
  if(!activeStore)throw new Error("GitHub data repository is not connected.");
  if(window.YARDHUB_GITHUB_OFFLINE)throw new Error("Refresh is unavailable offline. Reconnect to GitHub first.");
  activeStore.expireHead?.();
  const result=await activeStore.readDatabase();
  window.dispatchEvent(new CustomEvent("yardhub:shared-data-refreshed",{detail:{headSha:result.headSha,refreshedAt:new Date().toISOString()}}));
  return result;
};
window.addEventListener("beforeunload",()=>{void activeRuntime?.dispose?.()});
