// YARDHUB multi-company: keep a signed-in company session for THIS browser tab only.
//
// Choice (documented in the README): the company's GitHub token is never written to
// localStorage or sessionStorage in plaintext. After company sign-in the session
// (company id, repository and token) is encrypted with AES-GCM under a random,
// NON-EXTRACTABLE WebCrypto key. The key lives in IndexedDB (raw key bytes cannot be
// read back out), the ciphertext lives in this tab's sessionStorage. Closing the tab
// drops the ciphertext; "LOG OUT COMPANY" deletes both. This lets the same tab move
// between YARDHUB pages (launcher, R&M) without re-entering the company password,
// while nothing usable is left at rest in plaintext. The DEV ROOT token is memory-only.

const SESSION_KEY = "company-session:v1";
const DATABASE = "company-session-keys";
const STORE = "keys";
const MAX_KEY_AGE_MS = 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function scope() {
  const api = globalThis.YARDHUB_STORAGE_SCOPE;
  if (!api) throw new Error("WS PILOT storage scope is not loaded.");
  return api;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = scope().openBaseDatabase(DATABASE, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Session key storage unavailable."));
  });
}

async function withStore(mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const result = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(result?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function pruneOldKeys(keepId) {
  try {
    const db = await openDb();
    await new Promise(resolve => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const cursor = store.openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result; if (!c) return;
        if (c.key !== keepId && (!c.value?.createdAt || Date.now() - c.value.createdAt > MAX_KEY_AGE_MS)) c.delete();
        c.continue();
      };
      tx.oncomplete = resolve; tx.onerror = resolve;
    });
    db.close();
  } catch { /* best effort */ }
}

export async function saveCompanySession(session) {
  const keyId = crypto.randomUUID();
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await withStore("readwrite", store => store.put({ key, createdAt: Date.now() }, keyId));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = encoder.encode("yardhub:tab-session:v1:" + session.companyId);
  const plaintext = encoder.encode(JSON.stringify({
    companyId: session.companyId, name: session.name,
    owner: session.owner, repo: session.repo, branch: session.branch, token: session.token
  }));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, key, plaintext);
  scope().setBase(sessionStorage, SESSION_KEY, JSON.stringify({ keyId, companyId: session.companyId, iv: b64(iv), ciphertext: b64(ciphertext) }));
  scope().setActiveCompany(session.companyId);
  void pruneOldKeys(keyId);
}

export async function loadCompanySession() {
  let saved;
  try { saved = JSON.parse(scope().getBase(sessionStorage, SESSION_KEY) || "null"); } catch { saved = null; }
  if (!saved?.keyId || !saved?.ciphertext) return null;
  if (scope().activeCompany() !== saved.companyId) return null;
  const entry = await withStore("readonly", store => store.get(saved.keyId)).catch(() => null);
  if (!entry?.key) return null;
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unb64(saved.iv), additionalData: encoder.encode("yardhub:tab-session:v1:" + saved.companyId) },
      entry.key, unb64(saved.ciphertext)
    );
    const session = JSON.parse(decoder.decode(plaintext));
    return session.companyId === saved.companyId ? session : null;
  } catch { return null; }
}

export async function clearCompanySession() {
  let saved = null;
  try { saved = JSON.parse(scope().getBase(sessionStorage, SESSION_KEY) || "null"); } catch { saved = null; }
  scope().removeBase(sessionStorage, SESSION_KEY);
  if (saved?.keyId) await withStore("readwrite", store => store.delete(saved.keyId)).catch(() => null);
  scope().clearActiveCompany();
}
