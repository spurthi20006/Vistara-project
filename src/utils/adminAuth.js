const PBKDF2_ITERATIONS = 100000;
const PBKDF2_HASH_ALGO = 'SHA-256';
const PBKDF2_KEY_BITS = 256;

export const ADMIN_STORAGE_KEY = 'vistara-admin-accounts-v1';

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const normalized = String(hex || '').trim().toLowerCase();
  if (!normalized || normalized.length % 2 !== 0 || !/^[0-9a-f]+$/.test(normalized)) {
    return null;
  }
  const bytes = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < normalized.length; i += 2) {
    bytes[i / 2] = parseInt(normalized.slice(i, i + 2), 16);
  }
  return bytes;
}

function constantTimeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getSubtleCrypto() {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error(
      'Web Crypto API is unavailable in this browser context. Use localhost or HTTPS.'
    );
  }
  return cryptoObj.subtle;
}

export async function hashAdminPassword(password, saltHex) {
  const subtle = getSubtleCrypto();
  const saltBytes = hexToBytes(saltHex);
  if (!saltBytes) {
    throw new Error('Invalid password salt format.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(String(password || '')),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: PBKDF2_HASH_ALGO,
    },
    keyMaterial,
    PBKDF2_KEY_BITS
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export async function verifyAdminPassword(password, saltHex, expectedHashHex) {
  if (!password || !saltHex || !expectedHashHex) return false;
  const computed = await hashAdminPassword(password, saltHex);
  return constantTimeEqualHex(computed, String(expectedHashHex).trim().toLowerCase());
}

export function generateSaltHex(byteLength = 16) {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.getRandomValues) {
    throw new Error('Secure random generator is unavailable.');
  }
  const bytes = new Uint8Array(byteLength);
  cryptoObj.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function getEnvDevAdminRecord() {
  const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : null;
  if (!env || !env.DEV) return null;

  const email = String(env.VITE_DEV_ADMIN_EMAIL || '').trim().toLowerCase();
  const name = String(env.VITE_DEV_ADMIN_NAME || 'Vistara Administrator').trim();
  const passwordSalt = String(env.VITE_DEV_ADMIN_SALT || '').trim().toLowerCase();
  const passwordHash = String(env.VITE_DEV_ADMIN_HASH || '').trim().toLowerCase();

  if (!email || !passwordSalt || !passwordHash) {
    return null;
  }

  return {
    id: 'adm-primary',
    name,
    email,
    role: 'admin',
    roleLabel: 'Administrator',
    department: 'Campus Administration',
    passwordSalt,
    passwordHash,
    createdAt: '2026-12-12',
    updatedAt: '2026-12-12',
  };
}

export function sanitizeAdminSession(account) {
  if (!account) return null;
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    role: 'admin',
    roleLabel: account.roleLabel || 'Administrator',
    department: account.department || 'Campus Administration',
    avatar: account.avatar || '',
    updatedAt: account.updatedAt || new Date().toISOString().slice(0, 10),
  };
}
