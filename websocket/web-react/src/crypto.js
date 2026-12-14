// web-react/src/crypto.js
// Chiffrement côté client : ECDH + AES-256-CBC, miroir de server/crypto.js.
// Utilisé par useSocket.js et Sidebar.jsx (badge de chiffrement).
const ENCRYPTION_ENABLED = import.meta.env.VITE_ENCRYPTION !== 'off';
const SENSITIVE_FIELDS = new Set(['msg', 'password', 'content', 'reason', 'message', 'text']);

const bytesToBase64 = (bytes) => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const base64ToBytes = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

export async function createClientKeyPair() {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { pair, publicKey: bytesToBase64(publicKey) };
}

export async function deriveClientAesKey(pair, publicKeyBase64) {
  const publicKey = await crypto.subtle.importKey(
    'raw',
    base64ToBytes(publicKeyBase64),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, pair.privateKey, 256);
  const digest = await crypto.subtle.digest('SHA-256', secret);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-CBC' }, false, ['encrypt', 'decrypt']);
}

async function encryptValue(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(16));
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, new TextEncoder().encode(value));
  return { iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(ciphertext)) };
}

async function decryptValue(key, value) {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-CBC', iv: base64ToBytes(value.iv) },
    key,
    base64ToBytes(value.data)
  );
  return new TextDecoder().decode(plaintext);
}

async function transformPayload(key, payload, decrypt) {
  if (Array.isArray(payload)) return Promise.all(payload.map((item) => transformPayload(key, item, decrypt)));
  if (!payload || typeof payload !== 'object') return payload;
  const entries = await Promise.all(Object.entries(payload).map(async ([field, value]) => {
    if (SENSITIVE_FIELDS.has(field) && (typeof value === 'string' || (value && typeof value === 'object'))) {
      if (decrypt) return [field, typeof value === 'object' ? await decryptValue(key, value) : value];
      return [field, typeof value === 'string' ? await encryptValue(key, value) : value];
    }
    return [field, await transformPayload(key, value, decrypt)];
  }));
  return Object.fromEntries(entries);
}

export const encryptClientPayload = (key, payload) =>
  ENCRYPTION_ENABLED ? transformPayload(key, payload, false) : Promise.resolve(payload);

export const decryptClientPayload = (key, payload) =>
  ENCRYPTION_ENABLED ? transformPayload(key, payload, true) : Promise.resolve(payload);

export { ENCRYPTION_ENABLED };
