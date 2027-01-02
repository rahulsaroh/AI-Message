import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_APP_SETTINGS } from './messagingHelpers';
import { decryptBackup, encryptBackup, type PostlineBackupPayload } from './backupCrypto';

const samplePayload: PostlineBackupPayload = {
  version: 1,
  createdAt: 1700000000000,
  threads: [
    {
      id: 't1',
      senderName: 'Mom',
      senderHandle: '+14155550102',
      channel: 'chat',
      category: 'family',
      classificationReason: 'Family contact',
      unreadCount: 0,
      messages: [
        {
          id: 'm1',
          text: 'Dinner at 7?',
          timestamp: 1700000000000,
          direction: 'incoming',
          channel: 'chat',
        },
      ],
    },
  ],
  customGroups: [{ id: 'custom:travel', name: 'Travel', createdAt: 1700000000000 }],
  rules: [],
  quickResponses: [],
  scheduledMessages: [],
  trash: [],
  settings: DEFAULT_APP_SETTINGS,
  privacy: { incognitoRead: false, autoBlockSpammers: true, lockedCategories: [] },
  blockedNumbers: [],
};

test('encryptBackup and decryptBackup round-trip data safely and reject wrong passwords', async () => {
  const encrypted = await encryptBackup(samplePayload, 'postline-secret');
  assert.equal(encrypted.includes('Dinner at 7?'), false);

  const decrypted = await decryptBackup(encrypted, 'postline-secret');
  assert.equal(decrypted.threads[0].senderName, 'Mom');
  assert.equal(decrypted.customGroups[0].name, 'Travel');

  await assert.rejects(() => decryptBackup(encrypted, 'wrong-password'));
});
