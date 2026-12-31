import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCallerRisk } from './callerId';
import type { BlockedNumberEntry, MessageThread } from '../types';

test('classifies blocked, spam-history, safe-contact, and unknown callers accurately', () => {
  const blocked: BlockedNumberEntry[] = [
    { phoneDigits: '18005559999', phone: '+18005559999', label: 'Telemarketer', reason: 'spam', addedAt: 1 },
  ];
  const threads: MessageThread[] = [
    {
      id: 't-spam',
      senderName: '+1 888 555 0140',
      senderHandle: '+18885550140',
      channel: 'sms',
      category: 'spam',
      classificationReason: 'Phishing link',
      unreadCount: 0,
      messages: [],
    },
    {
      id: 't-mom',
      senderName: 'Mom',
      senderHandle: '+1 415 555 0102',
      channel: 'chat',
      category: 'family',
      classificationReason: 'Family',
      unreadCount: 0,
      messages: [],
    },
  ];

  assert.equal(evaluateCallerRisk('+1 800 555 9999', blocked, threads).level, 'spam');
  assert.equal(evaluateCallerRisk('+1 888 555 0140', blocked, threads).level, 'spam');
  assert.equal(evaluateCallerRisk('+1 415 555 0102', blocked, threads).level, 'safe');
  assert.equal(evaluateCallerRisk('+1 999 555 0123', blocked, threads).level, 'unknown');
});
