import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const KEY_BYTES = 32;

export class InvalidSessionEncryptionKeyError extends Error {
  constructor() {
    super("Session encryption key must be 32 bytes.");
    this.name = "InvalidSessionEncryptionKeyError";
  }
}

export class InvalidSessionCiphertextError extends Error {
  constructor() {
    super("Session ciphertext is invalid.");
    this.name = "InvalidSessionCiphertextError";
  }
}

// Stored value is base64(iv || authTag || ciphertext).
export function encryptRefreshToken(
  plaintext: string,
  keyBase64: string,
): string {
  const key = readKey(keyBase64);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString("base64");
}

export function decryptRefreshToken(stored: string, keyBase64: string): string {
  const key = readKey(keyBase64);
  const packed = Buffer.from(stored, "base64");
  if (packed.length < IV_BYTES + AUTH_TAG_BYTES) {
    throw new InvalidSessionCiphertextError();
  }

  const iv = packed.subarray(0, IV_BYTES);
  const authTag = packed.subarray(IV_BYTES, IV_BYTES + AUTH_TAG_BYTES);
  const ciphertext = packed.subarray(IV_BYTES + AUTH_TAG_BYTES);

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_BYTES,
    });
    decipher.setAuthTag(authTag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new InvalidSessionCiphertextError();
  }
}

function readKey(keyBase64: string): Buffer {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== KEY_BYTES) {
    throw new InvalidSessionEncryptionKeyError();
  }
  return key;
}
