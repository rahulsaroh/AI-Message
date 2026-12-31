import test from 'node:test';
import assert from 'node:assert/strict';
import { CallDirectoryStore, RING_TIMEOUT_MS, normalizeDirectoryPhone } from './callDirectory.ts';

test('normalizes phone numbers strictly for directory lookup', () => {
  assert.deepEqual(normalizeDirectoryPhone('+1 (415) 555-0102'), {
    phoneDigits: '14155550102',
    phone: '+14155550102',
  });
  assert.equal(normalizeDirectoryPhone('12345'), null);
  assert.equal(normalizeDirectoryPhone('not-a-phone'), null);
});

test('registers multiple sockets per phone number and lists unique online entries', () => {
  const store = new CallDirectoryStore();
  store.register('s1', '+1 415 555 0102', 'Alice');
  store.register('s2', '+14155550102', 'Alice');
  store.register('s3', '+1 415 555 0199', 'Bob');

  const online = store.listOnline();
  assert.equal(online.length, 2);
  assert.equal(online.find((e) => e.displayName === 'Alice')?.socketCount, 2);
  assert.equal(store.isPhoneOnline('14155550102'), true);

  store.unregister('s1');
  assert.equal(store.isPhoneOnline('14155550102'), true);
  store.unregister('s2');
  assert.equal(store.isPhoneOnline('14155550102'), false);
});

test('creates, resolves, and declines ringing invites safely by role', () => {
  const store = new CallDirectoryStore();
  store.register('caller', '+1 415 555 0102', 'Alice');
  store.register('callee-tab-1', '+1 415 555 0199', 'Bob');
  store.register('callee-tab-2', '+1 415 555 0199', 'Bob');

  const res = store.createInvite({
    callId: 'c-1',
    roomId: 'postline-tel-14155550199',
    fromSocketId: 'caller',
    toPhone: '+14155550199',
    mode: 'video',
    now: 1000,
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.recipientSocketIds.sort(), ['callee-tab-1', 'callee-tab-2']);
  }

  // Caller cannot accept their own invite
  assert.equal(store.resolveInvite('c-1', 'caller', 'callee'), null);
  // Callee can accept it
  const accepted = store.resolveInvite('c-1', 'callee-tab-1', 'callee');
  assert.ok(accepted);
  assert.equal(accepted.roomId, 'postline-tel-14155550199');
  // Second accept returns null (already resolved)
  assert.equal(store.resolveInvite('c-1', 'callee-tab-2', 'callee'), null);
});

test('rejects ringing self or offline numbers and prunes expired invites', () => {
  const store = new CallDirectoryStore();
  store.register('s1', '+1 415 555 0102', 'Alice');
  store.register('s2', '+1 415 555 0199', 'Bob');

  const selfRes = store.createInvite({
    callId: 'c-self',
    roomId: 'r1',
    fromSocketId: 's1',
    toPhone: '+14155550102',
    mode: 'audio',
  });
  assert.equal(selfRes.ok, false);

  const offlineRes = store.createInvite({
    callId: 'c-off',
    roomId: 'r2',
    fromSocketId: 's1',
    toPhone: '+14155550888',
    mode: 'audio',
  });
  assert.equal(offlineRes.ok, false);

  store.createInvite({
    callId: 'c-exp',
    roomId: 'r3',
    fromSocketId: 's1',
    toPhone: '+14155550199',
    mode: 'video',
    now: 1000,
  });
  const expired = store.pruneExpired(1000 + RING_TIMEOUT_MS + 10);
  assert.equal(expired.length, 1);
  assert.equal(expired[0].callId, 'c-exp');
});
