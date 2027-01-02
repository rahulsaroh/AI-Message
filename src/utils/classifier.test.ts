import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMessage,
  extractBankDetails,
  extractOtpCode,
  extractSuggestedKeyword,
} from './classifier';
import type { ClassificationRule } from '../types';

test('classifies OTP messages and extracts 6-digit code and expiry', () => {
  const result = classifyMessage({
    senderName: 'HDFC-VERIFY',
    senderHandle: 'VM-HDFCBK',
    text: 'Your one-time password (OTP) is 482910. Valid for 10 minutes. Do not share this code.',
  });
  assert.equal(result.category, 'otp');
  assert.equal(result.meta.otpCode, '482910');
  assert.equal(result.meta.otpExpiresInMinutes, 10);
});

test('extracts OTP code from prefix style', () => {
  assert.equal(extractOtpCode('Use verification code: 7391 to sign in to Postline.'), '7391');
});

test('classifies bank debit transaction and extracts amount, account, and merchant', () => {
  const result = classifyMessage({
    senderName: 'Chase Alerts',
    senderHandle: '24273',
    text: 'Alert: $48.75 debited from card ending 4921 at Blue Bottle Coffee on Dec 30. Avl bal $2,410.22.',
  });
  assert.equal(result.category, 'bank');
  assert.equal(result.meta.transactionType, 'debit');
  assert.equal(result.meta.amount, '$48.75');
  assert.equal(result.meta.accountLast4, '4921');
  assert.equal(result.meta.merchant, 'Blue Bottle Coffee');
});

test('classifies bank credit deposit accurately', () => {
  const details = extractBankDetails('Your A/C XX8842 is credited with INR 45,000.00 via NEFT from Acme Studio.');
  assert.equal(details.transactionType, 'credit');
  assert.equal(details.amount, 'INR 45,000.00');
  assert.equal(details.accountLast4, '8842');
});

test('flags phishing and lottery spam even when mentioning bank keywords', () => {
  const result = classifyMessage({
    senderName: '+1 800 555 0199',
    senderHandle: '+18005550199',
    text: 'URGENT: Your KYC expired and account will be blocked today! Click here to claim https://bit.ly/fake-kyc',
  });
  assert.equal(result.category, 'spam');
  assert.ok((result.meta.spamSignals?.length ?? 0) >= 2);
});

test('groups family and friends threads properly', () => {
  const family = classifyMessage({
    senderName: 'Mom',
    senderHandle: '+1 415 555 0102',
    text: 'Are you coming over for Sunday dinner?',
    relationship: 'family',
  });
  assert.equal(family.category, 'family');

  const friend = classifyMessage({
    senderName: 'Rohan',
    senderHandle: '@rohan.k',
    text: 'Want to grab coffee after the game?',
    relationship: 'friend',
  });
  assert.equal(friend.category, 'friends');
});

test('classifies promotional and delivery messages', () => {
  const result = classifyMessage({
    senderName: 'Nordic Roast',
    senderHandle: '77410',
    text: 'Winter Flash Sale: flat 30% off whole bean subscriptions with free shipping. Reply STOP to unsubscribe.',
  });
  assert.equal(result.category, 'promo');
});

test('custom sender rule overrides automatic classification', () => {
  const rules: ClassificationRule[] = [
    {
      id: 'r1',
      label: 'Move Alex to Family',
      matchType: 'sender',
      pattern: 'alex',
      targetCategory: 'family',
      enabled: true,
    },
  ];
  const result = classifyMessage({
    senderName: 'Alex Patel',
    senderHandle: '+1 415 555 0188',
    text: 'Use code 1234 to open the gate',
    customRules: rules,
  });
  assert.equal(result.category, 'family');
  assert.equal(result.meta.matchedRuleId, 'r1');
});

test('custom keyword rule routes matching text to target category', () => {
  const rules: ClassificationRule[] = [
    {
      id: 'r2',
      label: 'Invoices to Banks',
      matchType: 'keyword',
      pattern: 'invoice',
      targetCategory: 'bank',
      enabled: true,
    },
  ];
  const result = classifyMessage({
    senderName: 'Studio Ops',
    senderHandle: 'ops@studio.co',
    text: 'Your monthly invoice #402 is ready for review.',
    customRules: rules,
  });
  assert.equal(result.category, 'bank');
  assert.equal(result.meta.matchedRuleId, 'r2');
});

test('extracts concise suggested keyword from message text while skipping stop words and URLs', () => {
  assert.equal(
    extractSuggestedKeyword('Your Amazon order #99281 has shipped https://amzn.to/abc'),
    'amazon order'
  );
  assert.equal(extractSuggestedKeyword('Hello from the team'), 'team');
  assert.equal(extractSuggestedKeyword('   12345  '), '');
});

test('senderMatchesPattern matches formatted phone numbers and alphanumeric sender IDs', async () => {
  const { senderMatchesPattern } = await import('./classifier');
  assert.equal(senderMatchesPattern('Mom', '+14155550102', '+1 415 555 0102'), true);
  assert.equal(senderMatchesPattern('Mom', '415-555-0102', '+1 415 555 0102'), true);
  assert.equal(senderMatchesPattern('Mom', '(415) 555 0102', '4155550102'), true);
  assert.equal(senderMatchesPattern('HDFC Alert', 'VM-HDFCBK', 'HDFCBK'), true);
  assert.equal(senderMatchesPattern('Stranger', '+19995550100', '+1 415 555 0102'), false);
});

test('upsertSenderAutoRouteRule deduplicates conflicting sender rules and puts latest rule first', async () => {
  const { upsertSenderAutoRouteRule } = await import('./classifier');
  const existing: ClassificationRule[] = [
    {
      id: 'r-other',
      label: 'Other',
      matchType: 'sender',
      pattern: 'chase',
      targetCategory: 'bank',
      enabled: true,
    },
    {
      id: 'r-old',
      label: 'Old Mom rule',
      matchType: 'sender',
      pattern: '+14155550102',
      targetCategory: 'family',
      enabled: true,
    },
  ];
  const updated = upsertSenderAutoRouteRule(existing, {
    senderName: 'Mom',
    senderHandle: '+1 415 555 0102',
    targetCategory: 'custom:work',
    groupLabel: 'Work',
  });
  assert.equal(updated.length, 2);
  assert.equal(updated[0].targetCategory, 'custom:work');
  assert.equal(updated[0].enabled, true);

  const routed = classifyMessage({
    senderName: 'Mom',
    senderHandle: '4155550102',
    text: 'Your OTP is 884422',
    customRules: updated,
  });
  assert.equal(routed.category, 'custom:work');
  assert.equal(routed.meta.matchedRuleId, updated[0].id);
});

test('routes company updates, flights, deliveries, and business sender IDs into unified Company & Promo group', async () => {
  const { CATEGORY_LABELS, isBusinessSenderId } = await import('./classifier');
  assert.equal(CATEGORY_LABELS.promo, 'Company & Promo');
  assert.equal(CATEGORY_LABELS.others, 'Others');
  assert.equal(isBusinessSenderId('26266'), true);
  assert.equal(isBusinessSenderId('AD-AIRTEL'), true);
  assert.equal(isBusinessSenderId('+1 415 555 0194'), false);

  const flight = classifyMessage({
    senderName: 'United Airlines',
    senderHandle: '26266',
    text: 'Flight UA 892 SFO to DEL confirmed. PNR: H7K2QP. Gate G12.',
    isSavedContact: false,
  });
  assert.equal(flight.category, 'promo');

  const delivery = classifyMessage({
    senderName: 'FedEx Alerts',
    senderHandle: '48773',
    text: 'FedEx package tracking ID 789456123012 is out for delivery today by 6:00 PM.',
    isSavedContact: false,
  });
  assert.equal(delivery.category, 'promo');

  const brand = classifyMessage({
    senderName: 'Zomato',
    senderHandle: 'ZOMATO',
    text: 'Hi, enjoy tonight!',
    isSavedContact: false,
  });
  assert.equal(brand.category, 'promo');
});

test('routes saved contacts to Friends and unsaved personal numbers to Others', () => {
  const saved = classifyMessage({
    senderName: 'Maya Chen',
    senderHandle: '+1 650 555 0171',
    text: 'Left my charger at your place yesterday!',
    isSavedContact: true,
  });
  assert.equal(saved.category, 'friends');

  const unsaved = classifyMessage({
    senderName: '+1 415 555 0194',
    senderHandle: '+14155550194',
    text: 'Hi, is this still available? Got your number from the neighborhood board.',
    isSavedContact: false,
  });
  assert.equal(unsaved.category, 'others');
});

test('moving a contact from Friends to Family creates a permanent Family rule', async () => {
  const { upsertSenderAutoRouteRule } = await import('./classifier');
  const nextRules = upsertSenderAutoRouteRule([], {
    senderName: 'Rohan Kulkarni',
    senderHandle: '@rohan.k',
    targetCategory: 'family',
    groupLabel: 'Family',
  });
  const futureMsg = classifyMessage({
    senderName: 'Rohan Kulkarni',
    senderHandle: '@rohan.k',
    text: 'Bringing extra shuttles tonight.',
    relationship: 'friend',
    isSavedContact: true,
    customRules: nextRules,
  });
  assert.equal(futureMsg.category, 'family');
  assert.equal(futureMsg.meta.matchedRuleId, nextRules[0].id);
});
