export function createClient() {
  const runtime = globalThis.__YARDHUB_GITHUB_DATA__;
  if (!runtime || typeof runtime.createClient !== "function") {
    throw new Error("GitHub-native WS PILOT services have not been initialised.");
  }
  return runtime.createClient();
}
