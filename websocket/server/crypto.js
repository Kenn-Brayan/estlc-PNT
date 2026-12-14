// websocket/server/crypto.js
// Chiffrement ECDH + AES-256-CBC des messages Socket.IO.
// Utilisé par server.js (key-exchange, chiffrement/déchiffrement des payloads).
const crypto = require('crypto');

const ENCRYPTION_ON = () => (process.env.ENCRYPTION || 'on').toLowerCase() !== 'off';

function createKeyPair() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    ecdh,
    publicKey: ecdh.getPublicKey(null, 'uncompressed').toString('base64')
  };
}

function deriveAesKey(ecdh, publicKeyBase64) {
  const peer = Buffer.from(publicKeyBase64, 'base64');
  const secret = ecdh.computeSecret(peer);
  return crypto.createHash('sha256').update(secret).digest();
}

function encryptField(aesKey, text) {
  if (!ENCRYPTION_ON() || aesKey == null) return text;
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', aesKey, iv);
  const encrypted = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return { iv: iv.toString('base64'), data: encrypted.toString('base64') };
}

function decryptField(aesKey, value) {
  if (!ENCRYPTION_ON() || aesKey == null) return value;
  if (!value || typeof value !== 'object' || !value.iv || !value.data) {
    throw new Error('Champ chiffré invalide');
  }
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-cbc',
      aesKey,
      Buffer.from(value.iv, 'base64')
    );
    return Buffer.concat([
      decipher.update(Buffer.from(value.data, 'base64')),
      decipher.final()
    ]).toString('utf8');
  } catch (_) {
    throw new Error('Déchiffrement échoué');
  }
}

const SENSITIVE_FIELDS = new Set(['msg', 'password', 'content', 'reason', 'message', 'text']);

function containsPlaintextSensitive(payload) {
  if (Array.isArray(payload)) return payload.some(containsPlaintextSensitive);
  if (!payload || typeof payload !== 'object') return false;
  return Object.entries(payload).some(([field, value]) => (
    (SENSITIVE_FIELDS.has(field) && typeof value === 'string')
    || containsPlaintextSensitive(value)
  ));
}

function transformPayload(aesKey, payload, decrypt) {
  if (Array.isArray(payload)) return payload.map((item) => transformPayload(aesKey, item, decrypt));
  if (!payload || typeof payload !== 'object') return payload;
  const result = {};
  for (const [field, value] of Object.entries(payload)) {
    if (SENSITIVE_FIELDS.has(field) && (typeof value === 'string' || (value && typeof value === 'object'))) {
      result[field] = decrypt
        ? (typeof value === 'object' ? decryptField(aesKey, value) : value)
        : (typeof value === 'string' ? encryptField(aesKey, value) : value);
    } else {
      result[field] = transformPayload(aesKey, value, decrypt);
    }
  }
  return result;
}

function encryptPayload(aesKey, payload) {
  if (!ENCRYPTION_ON()) return payload;
  return transformPayload(aesKey, payload, false);
}

function decryptPayload(aesKey, payload) {
  if (!ENCRYPTION_ON()) return payload;
  return transformPayload(aesKey, payload, true);
}

module.exports = {
  ENCRYPTION_ON,
  createKeyPair,
  deriveAesKey,
  encryptField,
  decryptField,
  encryptPayload,
  decryptPayload,
  containsPlaintextSensitive
};
