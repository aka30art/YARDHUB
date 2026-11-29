// In-memory fake of the parts of the GitHub REST / Git Data API that YARDHUB uses,
// with several repositories and per-token access control (fine-grained style).
// Tests only. No real GitHub account, token or repository is involved.
import { createHash } from "node:crypto";

export function createFakeGitHubMulti({ owner = "aka30art" } = {}) {
  let counter = 0;
  const repos = new Map();   // key "owner/name" lower -> repo
  const tokens = new Map();  // token -> { login, access: "all" | Set(keys), contents: "none"|"read"|"write", creation, scopes }
  const log = [];
  const blobSha = buf => createHash("sha1").update(Buffer.concat([Buffer.from("blob " + buf.length + "\0"), buf])).digest("hex");
  const key = (o, r) => (o + "/" + r).toLowerCase();

  function addRepository(name, { isPrivate = true, readme = true, files = {} } = {}) {
    const repo = { owner, name, private: isPrivate, blobs: new Map(), trees: new Map(), commits: new Map(), refs: new Map() };
    const tree = new Map();
    const put = (path, text) => { const buf = Buffer.from(text); const sha = blobSha(buf); repo.blobs.set(sha, buf.toString("base64")); tree.set(path, sha); };
    if (readme) put("README.md", "# " + name + "\n");
    for (const [path, text] of Object.entries(files)) put(path, text);
    repo.trees.set("tree-0", tree);
    repo.commits.set("commit-0", { tree: "tree-0", parents: [] });
    repo.refs.set("heads/main", "commit-0");
    repos.set(key(owner, name), repo);
    return repo;
  }
  function addToken(token, { login = owner, repos: access = [], contents = "write", creation = false, scopes = null } = {}) {
    tokens.set(token, { login, access: access === "all" ? "all" : new Set(access.map(n => key(owner, n))), contents, creation, scopes });
  }
  const canSee = (t, k) => t && (t.access === "all" || t.access.has(k)) && repos.has(k);
  const json = (status, body, headers = {}) => ({ status, contentType: "application/json", body: JSON.stringify(body), headers });

  function handle(method, url, body, headers) {
    const u = new URL(url);
    const auth = String(headers.authorization || headers.Authorization || "");
    const t = tokens.get(auth.replace(/^Bearer /, ""));
    log.push({ method, path: u.pathname, search: u.search, token: auth.replace(/^Bearer /, "") });
    if (!t) return json(401, { message: "Bad credentials" });
    const extra = t.scopes ? { "x-oauth-scopes": t.scopes } : {};
    const reply = (status, data) => json(status, data, extra);
    if (method === "GET" && u.pathname === "/user") return reply(200, { login: t.login });
    if (method === "GET" && u.pathname === "/user/repos") {
      const page = Number(u.searchParams.get("page") || 1);
      const list = [...repos.entries()].filter(([k, r]) => canSee(t, k) || !r.private).map(([, r]) => ({ full_name: r.owner + "/" + r.name, private: r.private }));
      return reply(200, page === 1 ? list : []);
    }
    if (method === "POST" && u.pathname === "/user/repos") {
      if (!t.creation) return reply(403, { message: "Resource not accessible by personal access token" });
      if (repos.has(key(owner, body.name))) return reply(422, { message: "name already exists on this account" });
      const repo = addRepository(body.name, { isPrivate: body.private === true, readme: body.auto_init === true });
      return reply(201, { full_name: repo.owner + "/" + repo.name, private: repo.private, default_branch: "main", html_url: "https://github.com/" + repo.owner + "/" + repo.name });
    }
    const m0 = u.pathname.match(/^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/);
    if (!m0) return reply(404, { message: "Not Found" });
    const k = key(decodeURIComponent(m0[1]), decodeURIComponent(m0[2]));
    if (!canSee(t, k)) return reply(404, { message: "Not Found" });
    const repo = repos.get(k), p = m0[3] || "";
    const write = method !== "GET";
    if (p !== "" && (t.contents === "none" || (write && t.contents !== "write"))) return reply(403, { message: "Resource not accessible by personal access token" });
    const fileTree = sha => repo.trees.get(sha) || new Map();
    if (method === "GET" && p === "") return reply(200, { full_name: repo.owner + "/" + repo.name, private: repo.private, archived: false, default_branch: "main", permissions: { admin: false, push: t.contents === "write", pull: t.contents !== "none" } });
    let m;
    if ((m = p.match(/^\/git\/(?:ref|refs)\/(heads\/.+)$/)) && method === "GET") {
      const sha = repo.refs.get(decodeURIComponent(m[1]));
      if (!sha) return reply(404, { message: "Not Found" });
      // Like GitHub: the ref carries an ETag and a matching If-None-Match answers 304 with no body.
      const etag = '"' + sha + '"', cors = { etag, "access-control-expose-headers": "ETag, Retry-After, X-RateLimit-Remaining, X-RateLimit-Reset" };
      if (String(headers["if-none-match"] || headers["If-None-Match"] || "") === etag) return { status: 304, contentType: "application/json", body: "", headers: { ...extra, ...cors } };
      return json(200, { ref: "refs/" + m[1], object: { sha, type: "commit" } }, { ...extra, ...cors });
    }
    if ((m = p.match(/^\/git\/refs\/(heads\/.+)$/)) && method === "PATCH") {
      const name = decodeURIComponent(m[1]), current = repo.refs.get(name), next = repo.commits.get(body.sha);
      if (!next || next.parents[0] !== current) return reply(422, { message: "Update is not a fast forward" });
      repo.refs.set(name, body.sha); return reply(200, { ref: "refs/" + name, object: { sha: body.sha } });
    }
    if (p === "/git/refs" && method === "POST") {
      const name = body.ref.replace(/^refs\//, "");
      if (repo.refs.has(name)) return reply(422, { message: "Reference already exists" });
      repo.refs.set(name, body.sha); return reply(201, { ref: body.ref, object: { sha: body.sha } });
    }
    if ((m = p.match(/^\/git\/commits\/(.+)$/)) && method === "GET") {
      const c = repo.commits.get(m[1]); return c ? reply(200, { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map(sha => ({ sha })) }) : reply(404, { message: "Not Found" });
    }
    if ((m = p.match(/^\/git\/trees\/(.+)$/)) && method === "GET") {
      let sha = decodeURIComponent(m[1]);
      if (!repo.trees.has(sha)) { const ref = repo.refs.get("heads/" + sha); if (ref) sha = repo.commits.get(ref).tree; }
      if (!repo.trees.has(sha)) return reply(404, { message: "Not Found" });
      return reply(200, { sha, truncated: false, tree: [...fileTree(sha)].map(([path, s]) => ({ path, type: "blob", mode: "100644", sha: s, size: Buffer.from(repo.blobs.get(s), "base64").length })) });
    }
    if ((m = p.match(/^\/git\/blobs\/(.+)$/)) && method === "GET") {
      const v = repo.blobs.get(m[1]); return v === undefined ? reply(404, { message: "Not Found" }) : reply(200, { sha: m[1], encoding: "base64", content: v, size: Buffer.from(v, "base64").length });
    }
    if (p === "/git/blobs" && method === "POST") {
      const buf = body.encoding === "base64" ? Buffer.from(body.content, "base64") : Buffer.from(body.content, "utf8");
      const sha = blobSha(buf); repo.blobs.set(sha, buf.toString("base64")); return reply(201, { sha });
    }
    if (p === "/git/trees" && method === "POST") {
      const next = new Map(body.base_tree ? fileTree(body.base_tree) : []);
      for (const e of body.tree) {
        if (e.sha === null) { next.delete(e.path); continue; }
        let sha = e.sha;
        if (sha === undefined && e.content !== undefined) { const buf = Buffer.from(e.content, "utf8"); sha = blobSha(buf); repo.blobs.set(sha, buf.toString("base64")); }
        next.set(e.path, sha);
      }
      const sha = "tree-" + (++counter); repo.trees.set(sha, next); return reply(201, { sha });
    }
    if (p === "/git/commits" && method === "POST") {
      const sha = "commit-" + (++counter); repo.commits.set(sha, { tree: body.tree, parents: body.parents || [] }); return reply(201, { sha });
    }
    if ((m = p.match(/^\/contents\/(.+)$/)) && method === "GET") {
      const ref = u.searchParams.get("ref") || "main";
      const commitSha = repo.commits.has(ref) ? ref : repo.refs.get(ref.startsWith("heads/") ? ref : "heads/" + ref);
      const tree = commitSha && fileTree(repo.commits.get(commitSha).tree), file = decodeURIComponent(m[1]), sha = tree?.get(file);
      if (sha) return reply(200, { type: "file", path: file, sha, encoding: "base64", content: repo.blobs.get(sha) });
      // Like GitHub: a directory path lists its direct children (name, path, sha, type).
      const prefix = file.replace(/\/$/, "") + "/", children = new Map();
      for (const [path, blob] of tree || []) {
        if (!path.startsWith(prefix)) continue;
        const rest = path.slice(prefix.length), slash = rest.indexOf("/");
        if (slash < 0) children.set(rest, { type: "file", name: rest, path, sha: blob });
        else if (!children.has(rest.slice(0, slash))) children.set(rest.slice(0, slash), { type: "dir", name: rest.slice(0, slash), path: prefix + rest.slice(0, slash), sha: null });
      }
      return children.size ? reply(200, [...children.values()]) : reply(404, { message: "Not Found" });
    }
    if ((m = p.match(/^\/contents\/(.+)$/)) && method === "PUT") {
      const file = decodeURIComponent(m[1]), branch = "heads/" + (body.branch || "main");
      const head = repo.refs.get(branch), tree = new Map(fileTree(repo.commits.get(head).tree)), current = tree.get(file);
      if (current && body.sha !== current) return reply(409, { message: "does not match" });
      if (!current && body.sha) return reply(409, { message: "does not match" });
      if (current && !body.sha) return reply(422, { message: "sha wasn't supplied" });
      const buf = Buffer.from(body.content, "base64"), sha = blobSha(buf); repo.blobs.set(sha, buf.toString("base64")); tree.set(file, sha);
      const treeSha = "tree-" + (++counter), commitSha = "commit-" + (++counter);
      repo.trees.set(treeSha, tree); repo.commits.set(commitSha, { tree: treeSha, parents: [head] }); repo.refs.set(branch, commitSha);
      return reply(current ? 200 : 201, { content: { path: file, sha }, commit: { sha: commitSha } });
    }
    return reply(404, { message: "Unhandled fake endpoint " + method + " " + p });
  }

  async function fetchImpl(input, init = {}) {
    const url = typeof input === "string" ? input : input.url;
    if (!String(url).startsWith("https://api.github.com/")) throw new Error("Fake GitHub refused non-GitHub host: " + url);
    const headers = {};
    const source = init.headers || (typeof input !== "string" ? input.headers : {}) || {};
    if (typeof source.forEach === "function") source.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    else for (const [k, v] of Object.entries(source)) headers[k.toLowerCase()] = v;
    let body = null;
    const raw = init.body ?? null;
    if (typeof raw === "string" && raw) { try { body = JSON.parse(raw); } catch { body = null; } }
    const result = handle(String(init.method || "GET").toUpperCase(), url, body, headers);
    return new Response(result.status === 304 ? null : result.body, { status: result.status, headers: { "Content-Type": "application/json", ...result.headers } });
  }

  function readFile(name, path) {
    const repo = repos.get(key(owner, name));
    if (!repo) return null;
    const tree = repo.trees.get(repo.commits.get(repo.refs.get("heads/main")).tree), sha = tree.get(path);
    return sha ? Buffer.from(repo.blobs.get(sha), "base64").toString("utf8") : null;
  }
  function listFiles(name) {
    const repo = repos.get(key(owner, name));
    return repo ? [...repo.trees.get(repo.commits.get(repo.refs.get("heads/main")).tree).keys()] : [];
  }
  return { owner, addRepository, addToken, handle, fetchImpl, readFile, listFiles, log, repos, tokens };
}
