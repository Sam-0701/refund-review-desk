export type EnvelopeType = 'cases' | 'results' | 'autosave';

export interface EncryptedEnvelopeHeader {
  v: 1;
  type: EnvelopeType;
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
}

export interface EncryptedEnvelope extends EncryptedEnvelopeHeader {
  ct: string;
}

export const ENVELOPE_VERSION = 1 as const;
export const KDF_ALGORITHM = 'PBKDF2-SHA256' as const;
export const MIN_KDF_ITERATIONS = 600_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;

export const UNIFORM_DECRYPT_ERROR = 'Wrong passphrase, or the file has been altered.';

export class DecryptionError extends Error {
  constructor(message = UNIFORM_DECRYPT_ERROR) {
    super(message);
    this.name = 'DecryptionError';
  }
}

export function encodeHeaderAad(header: EncryptedEnvelopeHeader): Uint8Array {
  const canonical = JSON.stringify({
    v: header.v,
    type: header.type,
    kdf: header.kdf,
    iter: header.iter,
    salt: header.salt,
    iv: header.iv,
  });
  return new TextEncoder().encode(canonical);
}

export function isValidEnvelopeShape(value: unknown): value is EncryptedEnvelope {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.v === ENVELOPE_VERSION &&
    (obj.type === 'cases' || obj.type === 'results' || obj.type === 'autosave') &&
    obj.kdf === KDF_ALGORITHM &&
    typeof obj.iter === 'number' &&
    Number.isInteger(obj.iter) &&
    obj.iter >= MIN_KDF_ITERATIONS &&
    typeof obj.salt === 'string' &&
    obj.salt.length > 0 &&
    typeof obj.iv === 'string' &&
    obj.iv.length > 0 &&
    typeof obj.ct === 'string' &&
    obj.ct.length > 0
  );
}

