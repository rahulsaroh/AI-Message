import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APP_SETTINGS,
  RETENTION_WINDOW_LABELS,
  applyRetentionSettings,
  countExpiredOtpMessages,
  countMessagesOlderThan,
  detectSuspiciousLinks,
  extractBankSummary,
  getDueScheduledMessages,
  getGroupRetentionWindow,
  parseCurrencyAmount,
  pruneExpiredOtps,
  setGroupRetentionWindow,
  sortThreadsPinnedFirst,
  toggleReaction,
} from './messagingHelpers';
import type { MessageThread, ScheduledMessage } from '../types';

test('parseCurrencyAmount parses INR, USD, EUR, GBP cleanly', () => {
  assert.deepEqual(parseCurrencyAmount('$42.50'), { value: 42.5, currency: '$' });
  assert.deepEqual(parseCurrencyAmount('INR 1,250'), { value: 1250, currency: '₹' });
  assert.deepEqual(parseCurrencyAmount('€100'), { value: 100, currency: '€' });
  assert.equal(parseCurrencyAmount('invalid'), null);
});

test('extractBankSummary computes credits, debits, net flow, and skips archived threads', () => {
  const threads: MessageThread[] = [
    {
      id: 'b1',
      senderName: 'HDFC Bank',
      senderHandle: 'HDFCBK',
      channel: 'sms',
      category: 'bank',
      classificationReason: 'Bank',
      unreadCount: 0,
      messages: [
        {
          id: 'm1',
          text: 'Debited',
          timestamp: 100,
          direction: 'incoming',
          channel: 'sms',
          meta: { reason: 'Bank', confidence: 'high', transactionType: 'debit', amount: '$120.50', merchant: 'Market' },
        },
        {
          id: 'm2',
          text: 'Credited',
          timestamp: 200,
          direction: 'incoming',
          channel: 'sms',
          meta: { reason: 'Bank', confidence: 'high', transactionType: 'credit', amount: '$500', merchant: 'Payroll' },
        },
      ],
    },
    {
      id: 'b2',
      senderName: 'Archived Bank',
      senderHandle: 'ARCH',
      channel: 'sms',
      category: 'bank',
      archived: true,
      classificationReason: 'Bank',
      unreadCount: 0,
      messages: [
        {
          id: 'm3',
          text: 'Debited',
          timestamp: 300,
          direction: 'incoming',
          channel: 'sms',
          meta: { reason: 'Bank', confidence: 'high', transactionType: 'debit', amount: '$999' },
        },
      ],
    },
  ];
  const summary = extractBankSummary(threads);
  assert.equal(summary.totalCredit, 500);
  assert.equal(summary.totalDebit, 120.5);
  assert.equal(summary.netFlow, 379.5);
  assert.equal(summary.transactionCount, 2);
  assert.equal(summary.byCurrency.length, 1);
  assert.equal(summary.transactions[0].id, 'm2');

  const mixedSummary = extractBankSummary([
    ...threads,
    {
      id: 'b-inr',
      senderName: 'HDFC',
      senderHandle: 'HDFC',
      channel: 'sms',
      category: 'bank',
      classificationReason: 'Bank',
      unreadCount: 0,
      messages: [
        {
          id: 'm-inr',
          text: 'Credited',
          timestamp: 400,
          direction: 'incoming',
          channel: 'sms',
          meta: { reason: 'Bank', confidence: 'high', transactionType: 'credit', amount: 'INR 45,000.00' },
        },
      ],
    },
  ]);
  assert.equal(mixedSummary.byCurrency.length, 2);
  const usd = mixedSummary.byCurrency.find((b) => b.currency === '$');
  const inr = mixedSummary.byCurrency.find((b) => b.currency === '₹');
  assert.equal(usd?.totalDebit, 120.5);
  assert.equal(usd?.totalCredit, 500);
  assert.equal(inr?.totalCredit, 45000);
  assert.equal(inr?.totalDebit, 0);
});

test('detectSuspiciousLinks flags shortened, IP, insecure login, and urgent phishing links', () => {
  assert.deepEqual(detectSuspiciousLinks('See our photos at https://example.com/album'), []);
  assert.equal(detectSuspiciousLinks('Urgent KYC update https://bit.ly/fake123').length, 1);
  assert.equal(detectSuspiciousLinks('Login now http://192.168.1.5/bank').length, 1);
  assert.equal(detectSuspiciousLinks('Claim your prize https://bonus.xyz/win').length, 1);
});

test('countExpiredOtpMessages and pruneExpiredOtps remove only expired incoming OTPs', () => {
  const now = 1_000_000;
  const threads: MessageThread[] = [
    {
      id: 'otp-old',
      senderName: 'Auth',
      senderHandle: 'AUTH',
      channel: 'sms',
      category: 'otp',
      classificationReason: 'OTP',
      unreadCount: 1,
      messages: [{ id: '1', text: 'Code 123456', timestamp: now - 20 * 60_000, direction: 'incoming', channel: 'sms' }],
    },
    {
      id: 'otp-fresh',
      senderName: 'BankOTP',
      senderHandle: 'BOTP',
      channel: 'sms',
      category: 'otp',
      classificationReason: 'OTP',
      unreadCount: 1,
      messages: [{ id: '2', text: 'Code 654321', timestamp: now - 2 * 60_000, direction: 'incoming', channel: 'sms' }],
    },
    {
      id: 'fam',
      senderName: 'Mom',
      senderHandle: '+15551112222',
      channel: 'chat',
      category: 'family',
      classificationReason: 'Family',
      unreadCount: 0,
      messages: [{ id: '3', text: 'Hi', timestamp: now - 60 * 60_000, direction: 'incoming', channel: 'chat' }],
    },
  ];
  assert.equal(countExpiredOtpMessages(threads, 15 * 60_000, now), 1);
  const pruned = pruneExpiredOtps(threads, 15 * 60_000, now);
  assert.equal(pruned.removedCount, 1);
  assert.equal(pruned.threads.length, 2);
  assert.equal(pruned.threads.some((t) => t.id === 'otp-old'), false);
});

test('toggleReaction adds, appends, and removes cleanly', () => {
  const r1 = toggleReaction(undefined, '👍', 'me');
  assert.deepEqual(r1, [{ emoji: '👍', by: ['me'] }]);
  const r2 = toggleReaction(r1, '👍', 'rahul');
  assert.deepEqual(r2, [{ emoji: '👍', by: ['me', 'rahul'] }]);
  const r3 = toggleReaction(r2, '👍', 'me');
  assert.deepEqual(r3, [{ emoji: '👍', by: ['rahul'] }]);
  const r4 = toggleReaction(r3, '👍', 'rahul');
  assert.deepEqual(r4, []);
});

test('getDueScheduledMessages splits due and pending sorted by sendAt', () => {
  const items: ScheduledMessage[] = [
    { id: 's1', threadId: 't1', text: 'later', channel: 'chat', sendAt: 300, createdAt: 10 },
    { id: 's2', threadId: 't1', text: 'now', channel: 'sms', sendAt: 100, createdAt: 10 },
    { id: 's3', threadId: 't2', text: 'also now', channel: 'chat', sendAt: 200, createdAt: 10 },
  ];
  const { due, remaining } = getDueScheduledMessages(items, 200);
  assert.deepEqual(due.map((i) => i.id), ['s2', 's3']);
  assert.deepEqual(remaining.map((i) => i.id), ['s1']);
});

test('sortThreadsPinnedFirst keeps pinned conversations on top ordered by latest timestamp', () => {
  const threads: MessageThread[] = [
    {
      id: 't1',
      senderName: 'Recent Unpinned',
      senderHandle: '1',
      channel: 'chat',
      category: 'friends',
      classificationReason: '',
      unreadCount: 0,
      messages: [{ id: 'a', text: 'hi', timestamp: 500, direction: 'incoming', channel: 'chat' }],
    },
    {
      id: 't2',
      senderName: 'Older Pinned',
      senderHandle: '2',
      channel: 'chat',
      category: 'family',
      pinned: true,
      classificationReason: '',
      unreadCount: 0,
      messages: [{ id: 'b', text: 'hi', timestamp: 100, direction: 'incoming', channel: 'chat' }],
    },
  ];
  const sorted = sortThreadsPinnedFirst(threads);
  assert.equal(sorted[0].id, 't2');
  assert.equal(sorted[1].id, 't1');
});

test('applyRetentionSettings removes expired OTP, promo, and spam messages while keeping starred and recent messages', () => {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const now = 100 * day;
  const threads: MessageThread[] = [
    {
      id: 'otp-24h',
      senderName: 'Auth',
      senderHandle: 'AUTH',
      channel: 'sms',
      category: 'otp',
      classificationReason: 'OTP',
      unreadCount: 2,
      messages: [
        { id: 'o1', text: 'Old OTP', timestamp: now - 25 * hour, direction: 'incoming', channel: 'sms' },
        { id: 'o2', text: 'Starred OTP', timestamp: now - 30 * hour, direction: 'incoming', channel: 'sms', starred: true },
        { id: 'o3', text: 'Recent OTP', timestamp: now - 2 * hour, direction: 'incoming', channel: 'sms' },
      ],
    },
    {
      id: 'promo-old',
      senderName: 'Store',
      senderHandle: 'STORE',
      channel: 'sms',
      category: 'promo',
      classificationReason: 'Promo',
      unreadCount: 0,
      messages: [
        { id: 'p1', text: '50% off', timestamp: now - 8 * day, direction: 'incoming', channel: 'sms' },
      ],
    },
    {
      id: 'spam-old',
      senderName: 'Scam',
      senderHandle: 'SCAM',
      channel: 'sms',
      category: 'spam',
      classificationReason: 'Spam',
      unreadCount: 0,
      messages: [
        { id: 's1', text: 'Win now', timestamp: now - 31 * day, direction: 'incoming', channel: 'sms' },
      ],
    },
  ];

  assert.equal(countMessagesOlderThan(threads, 'otp', '24h', now), 1);
  assert.equal(countMessagesOlderThan(threads, 'promo', '7d', now), 1);
  assert.equal(countMessagesOlderThan(threads, 'spam', '30d', now), 1);

  const testSettings = setGroupRetentionWindow(
    setGroupRetentionWindow(
      setGroupRetentionWindow(DEFAULT_APP_SETTINGS, 'otp', '24h'),
      'promo',
      '7d'
    ),
    'spam',
    '30d'
  );
  const res = applyRetentionSettings(threads, testSettings, now);
  assert.equal(res.removedOtp, 1);
  assert.equal(res.removedPromo, 1);
  assert.equal(res.removedSpam, 1);
  assert.equal(res.totalRemoved, 3);
  assert.equal(res.threads.length, 1);
  assert.deepEqual(
    res.threads[0].messages.map((m) => m.id),
    ['o2', 'o3']
  );
});

test('applyRetentionSettings supports per-group timers (1d, 3d, 15d) across built-in and custom groups', () => {
  const day = 24 * 60 * 60 * 1000;
  const now = 60 * day;
  assert.equal(RETENTION_WINDOW_LABELS['24h'], '1 day');
  assert.equal(RETENTION_WINDOW_LABELS['3d'], '3 days');
  assert.equal(RETENTION_WINDOW_LABELS['15d'], '15 days');

  let settings = setGroupRetentionWindow(DEFAULT_APP_SETTINGS, 'others', '3d');
  settings = setGroupRetentionWindow(settings, 'friends', '15d');
  settings = setGroupRetentionWindow(settings, 'custom:work', '24h');
  assert.equal(getGroupRetentionWindow(settings, 'others'), '3d');
  assert.equal(getGroupRetentionWindow(settings, 'friends'), '15d');
  assert.equal(getGroupRetentionWindow(settings, 'custom:work'), '24h');

  const threads: MessageThread[] = [
    {
      id: 'oth-1',
      senderName: '+1 415 555 0194',
      senderHandle: '+14155550194',
      channel: 'sms',
      category: 'others',
      classificationReason: 'Unsaved',
      unreadCount: 1,
      messages: [
        { id: 'u-old', text: 'Old', timestamp: now - 4 * day, direction: 'incoming', channel: 'sms' },
        { id: 'u-star', text: 'Starred', timestamp: now - 4 * day, direction: 'incoming', channel: 'sms', starred: true },
        { id: 'u-new', text: 'New', timestamp: now - 1 * day, direction: 'incoming', channel: 'sms' },
      ],
    },
    {
      id: 'fr-1',
      senderName: 'Maya',
      senderHandle: '+16505550171',
      channel: 'sms',
      category: 'friends',
      classificationReason: 'Saved',
      unreadCount: 0,
      messages: [
        { id: 'f-old', text: 'Old', timestamp: now - 16 * day, direction: 'incoming', channel: 'sms' },
      ],
    },
    {
      id: 'cw-1',
      senderName: 'Boss',
      senderHandle: '+14155550001',
      channel: 'sms',
      category: 'custom:work',
      classificationReason: 'Rule',
      unreadCount: 0,
      messages: [
        { id: 'w-old', text: 'Old', timestamp: now - 2 * day, direction: 'incoming', channel: 'sms' },
      ],
    },
  ];

  const res = applyRetentionSettings(threads, settings, now);
  assert.equal(res.removedByCategory.others, 1);
  assert.equal(res.removedByCategory.friends, 1);
  assert.equal(res.removedByCategory['custom:work'], 1);
  assert.equal(res.totalRemoved, 3);
  assert.equal(res.threads.length, 1);
  assert.deepEqual(res.threads[0].messages.map((m) => m.id), ['u-star', 'u-new']);
});
