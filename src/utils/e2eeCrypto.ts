export interface EncryptedPayload {
  alg: 'ECDH-P256+AES-GCM-256';
  iv: string; // base64
  ct: string; // base64
  senderPublicKeyJwk: JsonWebKey;
}

export interface StoredDeviceKeypair {
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function generateDeviceKeypair(): Promise<StoredDeviceKeypair> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKeyJwk, privateKeyJwk };
}

async function deriveAesKey(
  ownPrivateKeyJwk: JsonWebKey,
  peerPublicKeyJwk: JsonWebKey
): Promise<CryptoKey> {
  const ownPriv = await crypto.subtle.importKey(
    'jwk',
    ownPrivateKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const peerPub = await crypto.subtle.importKey(
    'jwk',
    peerPublicKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPub },
    ownPriv,
    256
  );

  const hkdfBase = await crypto.subtle.importKey('raw', sharedBits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(16),
      info: new TextEncoder().encode('postline-e2ee-v1'),
    },
    hkdfBase,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptChatText(
  plaintext: string,
  ownKeypair: StoredDeviceKeypair,
  peerPublicKeyJwk: JsonWebKey
): Promise<EncryptedPayload> {
  const aesKey = await deriveAesKey(ownKeypair.privateKeyJwk, peerPublicKeyJwk);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);

  return {
    alg: 'ECDH-P256+AES-GCM-256',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuffer)),
    senderPublicKeyJwk: ownKeypair.publicKeyJwk,
  };
}

export async function decryptChatText(
  payload: EncryptedPayload,
  ownKeypair: StoredDeviceKeypair
): Promise<string> {
  const aesKey = await deriveAesKey(ownKeypair.privateKeyJwk, payload.senderPublicKeyJwk);
  const iv = base64ToBytes(payload.iv);
  const ct = base64ToBytes(payload.ct);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    aesKey,
    ct as BufferSource
  );
  return new TextDecoder().decode(plainBuffer);
}

export function canonicalizeJwk(jwk: JsonWebKey): string {
  return JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y });
}

export async function computeSafetyNumber(
  keyA: JsonWebKey,
  keyB: JsonWebKey
): Promise<string> {
  const pair = [canonicalizeJwk(keyA), canonicalizeJwk(keyB)].sort().join('|');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pair));
  const bytes = new Uint8Array(digest);
  const digits: string[] = [];
  for (let i = 0; i < 30; i += 5) {
    // Take 4 bytes as unsigned int mod 100000 for 5-digit blocks (6 groups of 5 = 30 digits)
    const num =
      ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    digits.push(String(num % 100000).padStart(5, '0'));
  }
  return digits.join(' ');
}

export function generateSaltHex(length = 16): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPin(pin: string, saltHex: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`postline-lock:${saltHex}:${pin}`)
  );
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPin(pin: string, saltHex: string, expectedHash: string): Promise<boolean> {
  const computed = await hashPin(pin, saltHex);
  return computed === expectedHash;
}
