import test from 'node:test';
import assert from 'node:assert/strict';
import { CallRoomStore, MAX_ROOM_PEERS, sanitizeRoomId } from './callRooms';

test('sanitizes valid and invalid room IDs strictly', () => {
  assert.equal(sanitizeRoomId('Postline-Mom_123'), 'postline-mom_123');
  assert.equal(sanitizeRoomId('  room/../../bad  '), 'roombad');
  assert.equal(sanitizeRoomId('ab'), null);
  assert.equal(sanitizeRoomId(''), null);
});

test('handles idempotent joins and isolates rooms', () => {
  const store = new CallRoomStore();
  const a1 = store.join({ roomId: 'room-a', peerId: 'p1', displayName: 'Maya', mode: 'video' });
  assert.equal(a1.ok, true);
  if (!a1.ok) return;
  assert.equal(a1.isReconnect, false);
  assert.equal(a1.existingPeers.length, 0);

  // Reconnect with same peerId must not duplicate
  const a1Retry = store.join({ roomId: 'room-a', peerId: 'p1', displayName: 'Maya', mode: 'video' });
  assert.equal(a1Retry.ok, true);
  if (!a1Retry.ok) return;
  assert.equal(a1Retry.isReconnect, true);
  assert.equal(store.getCount('room-a'), 1);

  // Different room stays isolated
  const b1 = store.join({ roomId: 'room-b', peerId: 'p2', displayName: 'Rohan', mode: 'audio' });
  assert.equal(b1.ok, true);
  if (!b1.ok) return;
  assert.equal(b1.existingPeers.length, 0);
  assert.equal(store.getCount('room-b'), 1);
});

test('enforces max peer limit and cleans up empty rooms on leave', () => {
  const store = new CallRoomStore();
  for (let i = 0; i < MAX_ROOM_PEERS; i++) {
    const res = store.join({ roomId: 'cap-room', peerId: `p${i}`, displayName: `User ${i}`, mode: 'audio' });
    assert.equal(res.ok, true);
  }
  const extra = store.join({ roomId: 'cap-room', peerId: 'p-extra', displayName: 'Extra', mode: 'audio' });
  assert.equal(extra.ok, false);

  for (let i = 0; i < MAX_ROOM_PEERS; i++) {
    assert.equal(store.leave('cap-room', `p${i}`), true);
  }
  // Leaving again is a safe no-op
  assert.equal(store.leave('cap-room', 'p0'), false);
  assert.equal(store.getCount('cap-room'), 0);
});

test('updates peer media state accurately', () => {
  const store = new CallRoomStore();
  store.join({ roomId: 'media-room', peerId: 'p1', displayName: 'Elena', mode: 'video' });
  const updated = store.updateMediaState('media-room', 'p1', { audioEnabled: false, videoEnabled: false });
  assert.equal(updated?.audioEnabled, false);
  assert.equal(updated?.videoEnabled, false);
  assert.equal(store.updateMediaState('media-room', 'missing', { audioEnabled: false }), null);
});
