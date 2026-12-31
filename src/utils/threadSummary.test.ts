import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCatchUpSummary } from './threadSummary';
import type { MessageThread } from '../types';

test('returns null for short threads with fewer than 3 messages', () => {
  const thread: MessageThread = {
    id: 't1',
    senderName: 'Alex',
    senderHandle: '123',
    channel: 'chat',
    category: 'friends',
    classificationReason: '',
    unreadCount: 0,
    messages: [
      { id: '1', text: 'Hi', timestamp: 1, direction: 'incoming', channel: 'chat' },
    ],
  };
  assert.equal(buildCatchUpSummary(thread), null);
});

test('builds concise local catch-up summary with amounts, question, and latest snippet', () => {
  const thread: MessageThread = {
    id: 't2',
    senderName: 'Mom',
    senderHandle: '+14155550102',
    channel: 'chat',
    category: 'family',
    classificationReason: '',
    unreadCount: 1,
    messages: [
      { id: '1', text: 'Reached home safely.', timestamp: 1, direction: 'incoming', channel: 'chat' },
      { id: '2', text: 'Glad to hear!', timestamp: 2, direction: 'outgoing', channel: 'chat' },
      { id: '3', text: 'Can you bring fresh mangoes at 6?', timestamp: 3, direction: 'incoming', channel: 'chat' },
    ],
  };
  const summary = buildCatchUpSummary(thread);
  assert.ok(summary);
  assert.equal(summary.messageCount, 3);
  assert.equal(summary.incomingCount, 2);
  assert.equal(summary.latestQuestion, 'Can you bring fresh mangoes at 6?');
  assert.ok(summary.highlights.some((h) => h.includes('mangoes')));
});
