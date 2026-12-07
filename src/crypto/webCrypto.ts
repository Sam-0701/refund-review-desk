import {
  DecryptionError,
  ENVELOPE_VERSION,
  IV_BYTES,
  KDF_ALGORITHM,
  MIN_KDF_ITERATIONS,
  SALT_BYTES,
  encodeHeaderAad,
  isValidEnvelopeShape,
  type EncryptedEnvelope,
  type EncryptedEnvelopeHeader,
  type EnvelopeType,
} from './envelope';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    throw new DecryptionError();
  }
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(length));
  crypto.getRandomValues(bytes);
  return bytes;
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const copy = new Uint8Array(new ArrayBuffer(data.byteLength));
  copy.set(data);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  const view = new Uint8Array(digest);
  return Array.from(view, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number = MIN_KDF_ITERATIONS
): Promise<CryptoKey> {
  if (!passphrase || iterations < MIN_KDF_ITERATIONS) {
    throw new DecryptionError();
  }
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptWithKey(
  plaintextJson: unknown,
  key: CryptoKey,
  type: EnvelopeType,
  saltB64: string,
  iterations: number = MIN_KDF_ITERATIONS
): Promise<EncryptedEnvelope> {
  const iv = randomBytes(IV_BYTES);
  const header: EncryptedEnvelopeHeader = {
    v: ENVELOPE_VERSION,
    type,
    kdf: KDF_ALGORITHM,
    iter: iterations,
    salt: saltB64,
    iv: toBase64(iv),
  };

  const aad = new Uint8Array(new ArrayBuffer(encodeHeaderAad(header).byteLength));
  aad.set(encodeHeaderAad(header));

  const encoded = new TextEncoder().encode(JSON.stringify(plaintextJson));
  const plaintext = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  plaintext.set(encoded);

  const ciphertextBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: aad,
    },
    key,
    plaintext
  );

  return {
    ...header,
    ct: toBase64(new Uint8Array(ciphertextBuffer)),
  };
}

export async function encryptPayload(
  plaintextJson: unknown,
  passphrase: string,
  type: EnvelopeType,
  iterations: number = MIN_KDF_ITERATIONS
): Promise<EncryptedEnvelope> {
  if (!passphrase) {
    throw new Error('Passphrase is required for encryption.');
  }
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveAesGcmKey(passphrase, salt, iterations);
  return encryptWithKey(plaintextJson, key, type, toBase64(salt), iterations);
}

export async function decryptWithKey<T = unknown>(
  envelopeInput: unknown,
  key: CryptoKey,
  expectedType: EnvelopeType
): Promise<T> {
  if (!isValidEnvelopeShape(envelopeInput) || envelopeInput.type !== expectedType) {
    throw new DecryptionError();
  }

  const iv = fromBase64(envelopeInput.iv);
  const ct = fromBase64(envelopeInput.ct);
  if (iv.byteLength !== IV_BYTES) {
    throw new DecryptionError();
  }

  const header: EncryptedEnvelopeHeader = {
    v: envelopeInput.v,
    type: envelopeInput.type,
    kdf: envelopeInput.kdf,
    iter: envelopeInput.iter,
    salt: envelopeInput.salt,
    iv: envelopeInput.iv,
  };
  const rawAad = encodeHeaderAad(header);
  const aad = new Uint8Array(new ArrayBuffer(rawAad.byteLength));
  aad.set(rawAad);

  try {
    const plaintextBuffer = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad,
      },
      key,
      ct
    );
    const decoded = new TextDecoder().decode(plaintextBuffer);
    return JSON.parse(decoded) as T;
  } catch {
    throw new DecryptionError();
  }
}

export async function decryptEnvelope<T = unknown>(
  rawTextOrObject: string | unknown,
  passphrase: string,
  expectedType: EnvelopeType
): Promise<{ data: T; envelope: EncryptedEnvelope; key: CryptoKey }> {
  let parsed: unknown = rawTextOrObject;
  if (typeof rawTextOrObject === 'string') {
    try {
      parsed = JSON.parse(rawTextOrObject);
    } catch {
      throw new DecryptionError();
    }
  }

  if (!isValidEnvelopeShape(parsed) || parsed.type !== expectedType) {
    throw new DecryptionError();
  }

  const salt = fromBase64(parsed.salt);
  if (salt.byteLength !== SALT_BYTES) {
    throw new DecryptionError();
  }

  const key = await deriveAesGcmKey(passphrase, salt, parsed.iter);
  const data = await decryptWithKey<T>(parsed, key, expectedType);
  return { data, envelope: parsed, key };
}

export { toBase64, fromBase64 };

