import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSafetyNumber,
  decryptChatText,
  encryptChatText,
  generateDeviceKeypair,
  generateSaltHex,
  hashPin,
  verifyPin,
} from './e2eeCrypto';

test('ECDH P-256 + AES-GCM-256 encrypts and decrypts messages end-to-end', async () => {
  const alice = await generateDeviceKeypair();
  const bob = await generateDeviceKeypair();

  const secret = 'Meet at Terminal 3 Gate G12 at 7:45 PM.';
  const encrypted = await encryptChatText(secret, alice, bob.publicKeyJwk);

  assert.equal(encrypted.alg, 'ECDH-P256+AES-GCM-256');
  assert.notEqual(encrypted.ct, secret);

  const decrypted = await decryptChatText(encrypted, bob);
  assert.equal(decrypted, secret);
});

test('computeSafetyNumber is symmetric for both peers', async () => {
  const alice = await generateDeviceKeypair();
  const bob = await generateDeviceKeypair();

  const fpAlice = await computeSafetyNumber(alice.publicKeyJwk, bob.publicKeyJwk);
  const fpBob = await computeSafetyNumber(bob.publicKeyJwk, alice.publicKeyJwk);

  assert.equal(fpAlice, fpBob);
  assert.match(fpAlice, /^\d{5}( \d{5}){5}$/);
});

test('hashPin and verifyPin validate salted SHA-256 lock PINs safely', async () => {
  const salt = generateSaltHex();
  const hash = await hashPin('4829', salt);
  assert.notEqual(hash, '4829');
  assert.equal(await verifyPin('4829', salt, hash), true);
  assert.equal(await verifyPin('0000', salt, hash), false);
});
