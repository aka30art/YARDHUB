// YARDHUB multi-company platform: repository pinning and protected repositories.

// Application source and other apps' repositories can never be a company data store.
export const PROTECTED_REPOSITORIES = Object.freeze([
  "aka30art/downtime",
  "aka30art/downtimeui",
  "aka30art/yardhub",
  "aka30art/yardhub-data"
]);

export function repositoryKey(owner, repo) {
  return (String(owner || "").trim() + "/" + String(repo || "").trim()).toLowerCase();
}

export function isProtectedRepository(owner, repo, { platform = null } = {}) {
  const key = repositoryKey(owner, repo);
  if (PROTECTED_REPOSITORIES.includes(key)) return true;
  if (platform?.owner && platform?.repo && key === repositoryKey(platform.owner, platform.repo)) return true;
  return false;
}

function refusal(message) {
  return new Response(JSON.stringify({ message }), { status: 403, headers: { "Content-Type": "application/json" } });
}

// Wraps fetch so that a company session can only ever talk to ONE repository:
// https://api.github.com/repos/<owner>/<repo>[/...]. Any other GitHub path (another
// company's repository, the platform registry, /user/repos, search, ...) and any other
// host is refused locally before a request is sent, even if a token would allow it.
export function createRepositoryGuardedFetch({ owner, repo, fetchImpl = globalThis.fetch, apiBase = "https://api.github.com" } = {}) {
  if (!/^[A-Za-z0-9-]+$/.test(String(owner || "")) || !/^[A-Za-z0-9_.-]+$/.test(String(repo || ""))) {
    throw new TypeError("A company repository is required for a pinned session.");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("A fetch implementation is required.");
  const api = new URL(apiBase);
  const allowedRoot = ("/repos/" + owner + "/" + repo).toLowerCase();
  const guarded = async (input, init) => {
    const raw = typeof input === "string" ? input : input?.url;
    let url;
    try { url = new URL(String(raw || "")); } catch { return refusal("WS PILOT company session refused an invalid request URL."); }
    if (url.origin !== api.origin) return refusal("WS PILOT company session refused a request outside GitHub.");
    let path;
    try { path = decodeURIComponent(url.pathname).toLowerCase(); } catch { return refusal("WS PILOT company session refused an encoded request path."); }
    if (path.includes("/../") || path.endsWith("/..") || path.includes("\\")) return refusal("WS PILOT company session refused a path traversal.");
    if (path !== allowedRoot && !path.startsWith(allowedRoot + "/")) {
      return refusal("WS PILOT company session is pinned to " + owner + "/" + repo + " and refused " + url.pathname + ".");
    }
    return fetchImpl(input, init);
  };
  guarded.pinnedRepository = owner + "/" + repo;
  return guarded;
}
