import type {
  AppSettings,
  BlockedNumberEntry,
  ClassificationRule,
  CustomGroup,
  MessageThread,
  PrivacySettings,
  QuickResponse,
  ScheduledMessage,
  TrashEntry,
} from '../types';

export interface PostlineBackupPayload {
  version: 1;
  createdAt: number;
  threads: MessageThread[];
  customGroups: CustomGroup[];
  rules: ClassificationRule[];
  quickResponses: QuickResponse[];
  scheduledMessages: ScheduledMessage[];
  trash: TrashEntry[];
  settings: AppSettings;
  privacy: PrivacySettings;
  blockedNumbers: BlockedNumberEntry[];
}

interface EncryptedBackupEnvelope {
  format: 'postline-backup-v1';
  alg: 'AES-GCM-256';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ct: string;
  createdAt: number;
}

const BACKUP_ITERATIONS = 120_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackup(
  payload: PostlineBackupPayload,
  password: string
): Promise<string> {
  const trimmed = password.trim();
  if (trimmed.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(trimmed, salt, BACKUP_ITERATIONS);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext
  );
  const envelope: EncryptedBackupEnvelope = {
    format: 'postline-backup-v1',
    alg: 'AES-GCM-256',
    kdf: 'PBKDF2-SHA256',
    iterations: BACKUP_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertext)),
    createdAt: payload.createdAt,
  };
  return JSON.stringify(envelope, null, 2);
}

export async function decryptBackup(
  rawText: string,
  password: string
): Promise<PostlineBackupPayload> {
  let envelope: EncryptedBackupEnvelope;
  try {
    envelope = JSON.parse(rawText) as EncryptedBackupEnvelope;
  } catch {
    throw new Error('This file is not a valid Postline backup.');
  }
  if (
    !envelope ||
    envelope.format !== 'postline-backup-v1' ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ct
  ) {
    throw new Error('Unsupported or corrupted backup format.');
  }
  const trimmed = password.trim();
  if (trimmed.length < 4) {
    throw new Error('Enter the backup password (at least 4 characters).');
  }
  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const iterations = Math.max(10_000, Math.min(500_000, Number(envelope.iterations) || BACKUP_ITERATIONS));
  const key = await deriveAesKey(trimmed, salt, iterations);
  let decrypted: ArrayBuffer;
  try {
    decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
  } catch {
    throw new Error('Incorrect password or corrupted backup file.');
  }
  const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as PostlineBackupPayload;
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.threads)) {
    throw new Error('Backup data is missing required fields.');
  }
  return parsed;
}
