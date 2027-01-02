import assert from 'node:assert/strict';
import test from 'node:test';
import type { MessageThread } from '../types';
import { buildSpendingInsights } from './spendingInsights';

const makeBankThread = (): MessageThread => ({
  id: 'bank-1',
  senderName: 'Chase Alerts',
  senderHandle: 'CHASE',
  channel: 'sms',
  category: 'bank',
  classificationReason: 'Bank alert',
  unreadCount: 0,
  messages: [
    {
      id: 'm1',
      text: 'Debited $50 at Blue Bottle',
      timestamp: new Date(2026, 10, 10).getTime(),
      direction: 'incoming',
      channel: 'sms',
      meta: { transactionType: 'debit', amount: '$50.00', merchant: 'Blue Bottle', reason: 'Bank', confidence: 'high' },
    },
    {
      id: 'm2',
      text: 'Debited $150 at Whole Foods',
      timestamp: new Date(2026, 11, 5).getTime(),
      direction: 'incoming',
      channel: 'sms',
      meta: { transactionType: 'debit', amount: '$150.00', merchant: 'Whole Foods', reason: 'Bank', confidence: 'high' },
    },
    {
      id: 'm3',
      text: 'Credited $500 payroll',
      timestamp: new Date(2026, 11, 1).getTime(),
      direction: 'incoming',
      channel: 'sms',
      meta: { transactionType: 'credit', amount: '$500.00', merchant: 'Payroll', reason: 'Bank', confidence: 'high' },
    },
  ],
});

test('buildSpendingInsights aggregates debits, credits, average debit, top merchants, and monthly buckets', () => {
  const report = buildSpendingInsights([makeBankThread()]);
  assert.equal(report.currency, '$');
  assert.equal(report.totalDebit, 200);
  assert.equal(report.totalCredit, 500);
  assert.equal(report.netFlow, 300);
  assert.equal(report.averageDebit, 100);
  assert.equal(report.debitCount, 2);
  assert.equal(report.creditCount, 1);
  assert.equal(report.topMerchants[0].merchant, 'Whole Foods');
  assert.equal(report.topMerchants[0].sharePercent, 75);
  assert.equal(report.topMerchants[1].merchant, 'Blue Bottle');
  assert.equal(report.monthlyBuckets.length, 2);
});
