import { describe, expect, it } from 'vitest';
import {
  DecryptionError,
  MIN_KDF_ITERATIONS,
  PASSPHRASE_ALPHABET,
  UNIFORM_DECRYPT_ERROR,
  decryptEnvelope,
  encryptPayload,
  generatePassphrase,
  sha256Hex,
  type EncryptedEnvelope,
} from '../src/crypto';

function flipFirstBase64Byte(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  bytes[0] = bytes[0]! ^ 0xff;
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]!);
  }
  return btoa(out);
}

describe('crypto module', () => {
  const samplePayload = {
    meta: { file_id: 'f-1', file_date: '2026-12-08', row_count: 1 },
    cases: [{ case_id: 'C-001', refund_value: 1499 }],
  };

  it('encrypts and decrypts round-trip with PBKDF2-SHA256 (>=600k iter) and AES-256-GCM', async () => {
    const pass = generatePassphrase();
    const env = await encryptPayload(samplePayload, pass, 'cases');

    expect(env.v).toBe(1);
    expect(env.type).toBe('cases');
    expect(env.kdf).toBe('PBKDF2-SHA256');
    expect(env.iter).toBeGreaterThanOrEqual(MIN_KDF_ITERATIONS);

    const { data } = await decryptEnvelope<typeof samplePayload>(
      JSON.stringify(env),
      pass,
      'cases'
    );
    expect(data).toEqual(samplePayload);
  });

  it('produces distinct ciphertexts, salts, and IVs for identical plaintext and passphrase', async () => {
    const pass = 'K7QM-2XPD-9FTA-WH3N-RZ4C';
    const env1 = await encryptPayload(samplePayload, pass, 'cases');
    const env2 = await encryptPayload(samplePayload, pass, 'cases');

    expect(env1.salt).not.toBe(env2.salt);
    expect(env1.iv).not.toBe(env2.iv);
    expect(env1.ct).not.toBe(env2.ct);
  });

  it('rejects a wrong passphrase with the uniform error message', async () => {
    const env = await encryptPayload(samplePayload, 'K7QM-2XPD-9FTA-WH3N-RZ4C', 'cases');

    await expect(
      decryptEnvelope(env, 'WRONG-2XPD-9FTA-WH3N-RZ4C', 'cases')
    ).rejects.toThrow(UNIFORM_DECRYPT_ERROR);
  });

  it('rejects flipping bytes in ct, iv, or salt with the uniform error message', async () => {
    const pass = 'K7QM-2XPD-9FTA-WH3N-RZ4C';
    const env = await encryptPayload(samplePayload, pass, 'cases');

    const badCt: EncryptedEnvelope = { ...env, ct: flipFirstBase64Byte(env.ct) };
    const badIv: EncryptedEnvelope = { ...env, iv: flipFirstBase64Byte(env.iv) };
    const badSalt: EncryptedEnvelope = { ...env, salt: flipFirstBase64Byte(env.salt) };

    for (const tampered of [badCt, badIv, badSalt]) {
      await expect(decryptEnvelope(tampered, pass, 'cases')).rejects.toThrow(
        DecryptionError
      );
      await expect(decryptEnvelope(tampered, pass, 'cases')).rejects.toThrow(
        UNIFORM_DECRYPT_ERROR
      );
    }
  });

  it('rejects tampering with envelope header fields (AAD verification)', async () => {
    const pass = 'K7QM-2XPD-9FTA-WH3N-RZ4C';
    const env = await encryptPayload(samplePayload, pass, 'cases');

    const tamperedIter = { ...env, iter: env.iter + 1 };
    const tamperedLowIter = { ...env, iter: 1000 };
    const tamperedType = { ...env, type: 'results' as const };
    const tamperedVersion = { ...env, v: 2 };

    await expect(decryptEnvelope(tamperedIter, pass, 'cases')).rejects.toThrow(
      UNIFORM_DECRYPT_ERROR
    );
    await expect(decryptEnvelope(tamperedLowIter, pass, 'cases')).rejects.toThrow(
      UNIFORM_DECRYPT_ERROR
    );
    await expect(decryptEnvelope(tamperedType, pass, 'results')).rejects.toThrow(
      UNIFORM_DECRYPT_ERROR
    );
    await expect(decryptEnvelope(tamperedVersion, pass, 'cases')).rejects.toThrow(
      UNIFORM_DECRYPT_ERROR
    );
  });

  it('rejects opening a cases file as results and vice versa', async () => {
    const pass = 'K7QM-2XPD-9FTA-WH3N-RZ4C';
    const env = await encryptPayload(samplePayload, pass, 'cases');

    await expect(decryptEnvelope(env, pass, 'results')).rejects.toThrow(
      UNIFORM_DECRYPT_ERROR
    );
  });

  it('computes deterministic SHA-256 hex digest', async () => {
    const bytes = new TextEncoder().encode('hello-refund-desk');
    const h1 = await sha256Hex(bytes);
    const h2 = await sha256Hex(bytes);
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('passphrase generator', () => {
  it('generates 20 chars grouped as 4-4-4-4-4 from unambiguous alphabet', () => {
    for (let i = 0; i < 50; i++) {
      const p = generatePassphrase();
      expect(p).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$/);
      const raw = p.replace(/-/g, '');
      expect(raw).toHaveLength(20);
      for (const ch of raw) {
        expect(PASSPHRASE_ALPHABET).toContain(ch);
        expect('0O1IL').not.toContain(ch);
      }
    }
  });

  it('produces unique passphrases across 500 generations', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      seen.add(generatePassphrase());
    }
    expect(seen.size).toBe(500);
  });
});

