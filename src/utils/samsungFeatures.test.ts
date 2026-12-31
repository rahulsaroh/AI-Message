import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMapsLink,
  buildSmartReplies,
  buildVCardText,
  extractFirstUrl,
  formatAttachmentSummary,
  formatFileSize,
  getTrashDaysRemaining,
  groupContactsByInitial,
  pruneExpiredTrash,
} from './samsungFeatures';
import type { TrashEntry } from '../types';

test('buildSmartReplies returns contextual replies and skips otp/spam', () => {
  assert.deepEqual(buildSmartReplies('Your OTP code is 123456', 'otp'), []);
  assert.deepEqual(buildSmartReplies('Win a free prize now?', 'spam'), []);
  assert.ok(buildSmartReplies('Where are you right now?', 'family').includes('On my way!'));
  assert.ok(buildSmartReplies('Want to grab coffee tomorrow?', 'friends').includes('Sounds great!'));
  assert.ok(buildSmartReplies('Thanks for helping today!', 'friends').includes("You're welcome!"));
  assert.ok(buildSmartReplies('Are we still good for 6?', 'friends').length > 0);
  assert.deepEqual(buildSmartReplies('Just letting you know.', 'friends'), []);
});

test('extractFirstUrl finds valid http/https links and strips trailing punctuation', () => {
  assert.equal(
    extractFirstUrl('Check this out: https://example.com/news?a=1.'),
    'https://example.com/news?a=1'
  );
  assert.equal(extractFirstUrl('Visit javascript:alert(1) or ftp://files.example.com'), null);
  assert.equal(extractFirstUrl('Plain text without URLs'), null);
});

test('pruneExpiredTrash and getTrashDaysRemaining respect retention days', () => {
  const now = 100 * 24 * 60 * 60 * 1000;
  const dayMs = 24 * 60 * 60 * 1000;
  const baseThread = {
    id: 't1',
    senderName: 'Alex',
    senderHandle: '+14155550101',
    channel: 'sms' as const,
    category: 'friends' as const,
    classificationReason: 'test',
    unreadCount: 0,
    messages: [],
  };
  const entries: TrashEntry[] = [
    { id: 'fresh', kind: 'thread', deletedAt: now - 5 * dayMs, thread: baseThread },
    { id: 'expired', kind: 'thread', deletedAt: now - 31 * dayMs, thread: baseThread },
  ];
  const kept = pruneExpiredTrash(entries, 30, now);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, 'fresh');
  assert.equal(getTrashDaysRemaining(now - 5 * dayMs, 30, now), 25);
  assert.equal(getTrashDaysRemaining(now - 31 * dayMs, 30, now), 0);
});

test('formatFileSize, buildVCardText, buildMapsLink, and formatAttachmentSummary work cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2 KB');
  assert.equal(formatFileSize(1.5 * 1024 * 1024), '1.5 MB');

  const vcard = buildVCardText('Mom\r\n;Test', '+1 415 555 0100');
  assert.ok(vcard.includes('BEGIN:VCARD'));
  assert.ok(vcard.includes('FN:Mom Test'));
  assert.ok(vcard.includes('TEL;TYPE=CELL:+1 415 555 0100'));

  assert.equal(buildMapsLink(37.7749295, -122.4194155), 'https://maps.google.com/?q=37.774929%2C-122.419415');
  assert.equal(formatAttachmentSummary({ type: 'file', url: 'data:text/plain;base64,', name: 'notes.txt' }), 'File: notes.txt');
  assert.equal(formatAttachmentSummary({ type: 'location', url: 'https://maps.google.com/?q=1,2' }), 'Shared location');
  assert.equal(formatAttachmentSummary({ type: 'contact', url: 'data:text/vcard,', contactName: 'Sam' }), 'Contact: Sam');
});

test('groupContactsByInitial groups A-Z and puts symbols in # at the end', () => {
  const grouped = groupContactsByInitial([
    { id: '1', name: 'Zara', phone: '+111' },
    { id: '2', name: 'alice', phone: '+222' },
    { id: '3', name: '123 Bank', phone: '+333' },
    { id: '4', name: 'Aaron', phone: '+444' },
  ]);
  assert.deepEqual(
    grouped.map((g) => g.letter),
    ['A', 'Z', '#']
  );
  assert.deepEqual(
    grouped[0].items.map((c) => c.name),
    ['Aaron', 'alice']
  );
});
