// YARDHUB multi-company platform: password hashing and secret encryption.
// WebCrypto only (browser and Node 20+). No external libraries or hosts.
//
// - Passwords and PINs: PBKDF2-SHA256, random 16-byte salt, 600,000 iterations.
// - GitHub tokens: AES-256-GCM with a key derived (PBKDF2-SHA256, its own random
//   salt) from the owner's password. Additional authenticated data (AAD) binds each
//   ciphertext to one record, so it cannot be copied onto another record.

export const PBKDF2_ITERATIONS = 600000;
export const MIN_PBKDF2_ITERATIONS = 100000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function subtle() {
  const provider = globalThis.crypto;
  if (!provider?.subtle || typeof provider.getRandomValues !== "function") {
    throw new Error("Secure browser cryptography (WebCrypto) is unavailable. Platform login is blocked.");
  }
  return provider.subtle;
}

export function toBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(value) {
  const binary = atob(String(value || ""));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function randomBytes(length) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function checkIterations(iterations, minIterations) {
  if (!Number.isInteger(iterations) || iterations < minIterations || iterations > 10000000) {
    throw new Error("Unsupported key-derivation strength in the platform registry.");
  }
}

async function pbkdf2Bits(secret, salt, iterations, bits = 256) {
  const key = await subtle().importKey("raw", encoder.encode(String(secret)), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, bits));
}

async function pbkdf2AesKey(secret, salt, iterations) {
  const key = await subtle().importKey("raw", encoder.encode(String(secret)), "PBKDF2", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hashSecret(secret, { iterations = PBKDF2_ITERATIONS, minIterations = MIN_PBKDF2_ITERATIONS } = {}) {
  checkIterations(iterations, minIterations);
  const salt = randomBytes(16);
  const hash = await pbkdf2Bits(secret, salt, iterations);
  return { alg: "PBKDF2-SHA256", iterations, salt: toBase64(salt), hash: toBase64(hash) };
}

export async function verifySecret(secret, record, { minIterations = MIN_PBKDF2_ITERATIONS } = {}) {
  if (!record || record.alg !== "PBKDF2-SHA256") return false;
  checkIterations(record.iterations, minIterations);
  const expected = fromBase64(record.hash);
  const actual = await pbkdf2Bits(secret, fromBase64(record.salt), record.iterations, expected.length * 8 || 256);
  return constantTimeEqual(actual, expected);
}

export async function encryptSecret(plaintext, password, aad, { iterations = PBKDF2_ITERATIONS, minIterations = MIN_PBKDF2_ITERATIONS } = {}) {
  if (!aad) throw new Error("Encryption context (AAD) is required.");
  checkIterations(iterations, minIterations);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await pbkdf2AesKey(password, salt, iterations);
  const ciphertext = await subtle().encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(aad), tagLength: 128 },
    key,
    encoder.encode(String(plaintext))
  );
  return { alg: "AES-256-GCM", kdf: "PBKDF2-SHA256", iterations, salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(ciphertext) };
}

export async function decryptSecret(blob, password, aad, { minIterations = MIN_PBKDF2_ITERATIONS } = {}) {
  if (!blob || blob.alg !== "AES-256-GCM" || blob.kdf !== "PBKDF2-SHA256") throw new Error("Unsupported encrypted token format.");
  checkIterations(blob.iterations, minIterations);
  const key = await pbkdf2AesKey(password, fromBase64(blob.salt), blob.iterations);
  try {
    const plaintext = await subtle().decrypt(
      { name: "AES-GCM", iv: fromBase64(blob.iv), additionalData: encoder.encode(aad), tagLength: 128 },
      key,
      fromBase64(blob.ciphertext)
    );
    return decoder.decode(plaintext);
  } catch {
    const error = new Error("The encrypted token could not be unlocked with this password for this record.");
    error.code = "YARDHUB_DECRYPT_FAILED";
    throw error;
  }
}
