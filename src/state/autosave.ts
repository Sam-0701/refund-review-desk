import {
  MIN_KDF_ITERATIONS,
  SALT_BYTES,
  decryptWithKey,
  deriveAesGcmKey,
  encryptWithKey,
  fromBase64,
  randomBytes,
  toBase64,
  type EncryptedEnvelope,
} from '../crypto';
import type { CaseDecision } from '../data';

const DB_NAME = 'refund-review-desk';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';

export interface SavedProgressPayload {
  fileDate: string;
  currentIndex: number;
  decisions: Record<string, CaseDecision>;
}

export interface SavedSessionRecord {
  inputSha256: string;
  fileName: string;
  encryptedInputText: string;
  autosaveSaltB64: string;
  autosaveIter: number;
  encryptedProgress: EncryptedEnvelope;
  updatedAt: string;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'inputSha256' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB.'));
  });
}

export async function getSavedSession(
  inputSha256: string
): Promise<SavedSessionRecord | null> {
  const db = await openDatabase();
  try {
    return await new Promise<SavedSessionRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(inputSha256);
      req.onsuccess = () => resolve((req.result as SavedSessionRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function getLatestSavedSession(): Promise<SavedSessionRecord | null> {
  const db = await openDatabase();
  try {
    return await new Promise<SavedSessionRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = (req.result as SavedSessionRecord[]) ?? [];
        if (all.length === 0) {
          resolve(null);
          return;
        }
        all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        resolve(all[0] ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function createAutosaveKey(
  passphrase: string,
  existingSaltB64?: string,
  iter: number = MIN_KDF_ITERATIONS
): Promise<{ key: CryptoKey; saltB64: string; iter: number }> {
  if (existingSaltB64) {
    const saltBytes = fromBase64(existingSaltB64);
    const key = await deriveAesGcmKey(passphrase, saltBytes, iter);
    return { key, saltB64: existingSaltB64, iter };
  }
  const saltBytes = randomBytes(SALT_BYTES);
  const saltB64 = toBase64(saltBytes);
  const key = await deriveAesGcmKey(passphrase, saltBytes, iter);
  return { key, saltB64, iter };
}

export async function saveEncryptedProgress(params: {
  inputSha256: string;
  fileName: string;
  encryptedInputText: string;
  autosaveKey: CryptoKey;
  autosaveSaltB64: string;
  autosaveIter: number;
  progress: SavedProgressPayload;
}): Promise<void> {
  const encryptedProgress = await encryptWithKey(
    params.progress,
    params.autosaveKey,
    'autosave',
    params.autosaveSaltB64,
    params.autosaveIter
  );

  const record: SavedSessionRecord = {
    inputSha256: params.inputSha256,
    fileName: params.fileName,
    encryptedInputText: params.encryptedInputText,
    autosaveSaltB64: params.autosaveSaltB64,
    autosaveIter: params.autosaveIter,
    encryptedProgress,
    updatedAt: new Date().toISOString(),
  };

  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function decryptSavedProgress(
  record: SavedSessionRecord,
  passphrase: string
): Promise<{ progress: SavedProgressPayload; autosaveKey: CryptoKey }> {
  const saltBytes = fromBase64(record.autosaveSaltB64);
  const autosaveKey = await deriveAesGcmKey(passphrase, saltBytes, record.autosaveIter);
  const progress = await decryptWithKey<SavedProgressPayload>(
    record.encryptedProgress,
    autosaveKey,
    'autosave'
  );
  return { progress, autosaveKey };
}

export async function clearSavedSession(inputSha256: string): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(inputSha256);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function clearAllSavedSessions(): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

