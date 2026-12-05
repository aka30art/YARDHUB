import { createGitHubTableClient } from "./github-table-client.js";
import { createGitHubStorageClient } from "./github-storage-client.js";

function makeResponseError(message, status = 500) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function createGitHubDataClient({
  store,
  storageClient = null,
  actorId = "YARDHUB-EDGE-SERVICE",
  rpcHandlers = {},
  handlers = globalThis.__YARDHUB_EDGE_HANDLERS__ || {},
  originProvider = () => globalThis.location?.origin || "https://aka30art.github.io"
} = {}) {
  if (!store) throw new TypeError("A GitHub data store is required.");
  const tables = createGitHubTableClient({ store, actorId, rpcHandlers });
  const storage = storageClient || createGitHubStorageClient({ store });

  const functions = {
    async invoke(name, options = {}) {
      const handler = handlers[String(name || "")];
      if (typeof handler !== "function") return { data: null, error: makeResponseError("GitHub-native function is not registered: " + name, 404) };
      try {
        const request = new Request("https://github-native.invalid/functions/v1/" + encodeURIComponent(name), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            origin: originProvider(),
            ...(options.headers || {})
          },
          body: JSON.stringify(options.body || {})
        });
        const response = await handler(request);
        const raw = await response.text();
        let data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
        return response.ok ? { data, error: null } : { data: null, error: makeResponseError(data?.error || "GitHub-native function request failed.", response.status) };
      } catch (error) {
        return { data: null, error };
      }
    }
  };

  // GitHub mode deliberately has no realtime transport or background polling,
  // so this client exposes no channel surface at all. The application
  // refreshes shared state only when the user requests it.

  return Object.freeze({
    from: tables.from,
    storage,
    functions,
    rpc: tables.rpc
  });
}
