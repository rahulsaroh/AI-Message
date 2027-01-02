import assert from 'node:assert/strict';
import test from 'node:test';
import type { MessageThread } from '../types';
import {
  extractOtpFromText,
  getOtpExpiryStatus,
  threadMatchesSearchFilter,
} from './searchFilters';

const threadBase: MessageThread = {
  id: 't1',
  senderName: 'Alice',
  senderHandle: '+14155550101',
  channel: 'sms',
  category: 'friends',
  classificationReason: 'Contact',
  unreadCount: 1,
  messages: [
    {
      id: 'm1',
      text: 'Check out https://example.com/trip',
      timestamp: 1000,
      direction: 'incoming',
      channel: 'sms',
      starred: true,
      attachment: { type: 'image', url: 'data:image/png;base64,AA==' },
    },
  ],
};

test('threadMatchesSearchFilter supports all inbox filter chips', () => {
  assert.equal(threadMatchesSearchFilter(threadBase, 'all'), true);
  assert.equal(threadMatchesSearchFilter(threadBase, 'unread'), true);
  assert.equal(threadMatchesSearchFilter(threadBase, 'starred'), true);
  assert.equal(threadMatchesSearchFilter(threadBase, 'media'), true);
  assert.equal(threadMatchesSearchFilter(threadBase, 'links'), true);
  assert.equal(threadMatchesSearchFilter(threadBase, 'otp'), false);

  const readPlain: MessageThread = {
    ...threadBase,
    unreadCount: 0,
    messages: [{ id: 'm2', text: 'Hey there', timestamp: 2000, direction: 'incoming', channel: 'sms' }],
  };
  assert.equal(threadMatchesSearchFilter(readPlain, 'unread'), false);
  assert.equal(threadMatchesSearchFilter(readPlain, 'starred'), false);
  assert.equal(threadMatchesSearchFilter(readPlain, 'media'), false);
  assert.equal(threadMatchesSearchFilter(readPlain, 'links'), false);
});

test('extractOtpFromText detects OTP codes only with verification context', () => {
  assert.equal(extractOtpFromText('Your Google verification code is 849201.'), '849201');
  assert.equal(extractOtpFromText('Use OTP 4421 to login.'), '4421');
  assert.equal(extractOtpFromText('Meet me at 1234 Main Street'), undefined);
});

test('getOtpExpiryStatus computes active, expiring, and expired states', () => {
  const start = 1_000_000;
  assert.deepEqual(getOtpExpiryStatus(start, 10, start + 2 * 60_000), {
    state: 'active',
    label: 'Expires in 8 min',
  });
  assert.deepEqual(getOtpExpiryStatus(start, 10, start + 9 * 60_000), {
    state: 'expiring',
    label: 'Expires in 1 min',
  });
  assert.deepEqual(getOtpExpiryStatus(start, 10, start + 11 * 60_000), {
    state: 'expired',
    label: 'Expired',
  });
});
