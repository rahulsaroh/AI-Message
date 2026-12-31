import test from 'node:test';
import assert from 'node:assert/strict';
import { isDuplicateIncomingSms, mapNativeSmsToThreads, mergeNativeSmsIntoThreads } from './smsMapper';

test('groups native SMS records by thread and auto-classifies OTP and bank alerts', () => {
  const threads = mapNativeSmsToThreads([
    {
      id: '1',
      threadId: '10',
      address: 'VM-HDFCBK',
      body: 'INR 500.00 debited from A/C XX1234 via UPI to Cafe on Dec 30. Avl bal INR 9,000.00.',
      timestamp: 1000,
      direction: 'incoming',
      read: false,
    },
    {
      id: '2',
      threadId: '11',
      address: '22000',
      body: 'Your Google verification code is 774411. Valid for 5 minutes.',
      timestamp: 2000,
      direction: 'incoming',
      read: false,
    },
    {
      id: '3',
      threadId: '12',
      address: '+1 415 555 0102',
      contactName: 'Mom',
      body: 'Call me when you are free',
      timestamp: 1500,
      direction: 'incoming',
      read: true,
    },
    {
      id: '4',
      threadId: '12',
      address: '+1 415 555 0102',
      body: 'Sure, calling in 10 mins!',
      timestamp: 1600,
      direction: 'outgoing',
      read: true,
    },
  ]);

  assert.equal(threads.length, 3);
  assert.equal(threads[0].category, 'otp');
  assert.equal(threads[0].messages[0].meta?.otpCode, '774411');

  assert.equal(threads[1].senderName, 'Mom');
  assert.equal(threads[1].category, 'family');
  assert.equal(threads[1].messages.length, 2);
  assert.equal(threads[1].messages[1].direction, 'outgoing');

  assert.equal(threads[2].category, 'bank');
  assert.equal(threads[2].unreadCount, 1);
});

test('suppresses duplicate incoming SMS events emitted by both SMS_RECEIVED and SMS_DELIVER', () => {
  const existing = mapNativeSmsToThreads([
    {
      id: '9',
      address: '+14155550199',
      body: 'Your login code is 112233',
      timestamp: 100000,
      direction: 'incoming',
    },
  ]);

  assert.equal(
    isDuplicateIncomingSms(existing, {
      id: '10',
      address: '+1 415 555 0199',
      body: 'Your login code is 112233',
      timestamp: 102500,
      direction: 'incoming',
    }),
    true
  );

  assert.equal(
    isDuplicateIncomingSms(existing, {
      id: '11',
      address: '+1 415 555 0199',
      body: 'Different message',
      timestamp: 102500,
      direction: 'incoming',
    }),
    false
  );
});

test('merges newly received SMS incrementally without dropping existing messages or pin state', () => {
  const base = mapNativeSmsToThreads([
    {
      id: '1',
      threadId: '12',
      address: '+1 415 555 0102',
      contactName: 'Mom',
      body: 'First SMS',
      timestamp: 1000,
      direction: 'incoming',
      read: true,
    },
  ]);
  base[0].pinned = true;

  const { threads, addedCount } = mergeNativeSmsIntoThreads(base, [
    {
      id: '1',
      threadId: '12',
      address: '+1 415 555 0102',
      contactName: 'Mom',
      body: 'First SMS',
      timestamp: 1000,
      direction: 'incoming',
      read: true,
    },
    {
      id: '2',
      threadId: '12',
      address: '+1 415 555 0102',
      contactName: 'Mom',
      body: 'Just landed!',
      timestamp: 50000,
      direction: 'incoming',
      read: false,
    },
    {
      id: '3',
      threadId: '99',
      address: '22000',
      body: 'Your login OTP is 654321.',
      timestamp: 60000,
      direction: 'incoming',
      read: false,
    },
  ]);

  assert.equal(addedCount, 2);
  assert.equal(threads.length, 2);
  const mom = threads.find((t) => t.senderName === 'Mom')!;
  assert.equal(mom.pinned, true);
  assert.equal(mom.messages.length, 2);
  assert.equal(mom.unreadCount, 1);
  const otp = threads.find((t) => t.category === 'otp')!;
  assert.equal(otp.messages[0].meta?.otpCode, '654321');
});

test('merges older read SMS history chronologically without bumping unread count or unarchiving', () => {
  const base = mapNativeSmsToThreads([
    {
      id: '20',
      threadId: '12',
      address: '+1 415 555 0102',
      contactName: 'Mom',
      body: 'Latest message',
      timestamp: 90000,
      direction: 'incoming',
      read: true,
    },
  ]);
  base[0].archived = true;

  const { threads, addedCount } = mergeNativeSmsIntoThreads(base, [
    {
      id: '10',
      threadId: '12',
      address: '+1 415 555 0102',
      contactName: 'Mom',
      body: 'Old message from last year',
      timestamp: 1000,
      direction: 'incoming',
      read: true,
    },
    {
      id: '11',
      threadId: '12',
      address: '+1 415 555 0102',
      body: 'Old reply',
      timestamp: 2000,
      direction: 'outgoing',
      read: true,
    },
  ]);

  assert.equal(addedCount, 2);
  assert.equal(threads[0].messages.length, 3);
  assert.equal(threads[0].messages[0].text, 'Old message from last year');
  assert.equal(threads[0].messages[2].text, 'Latest message');
  assert.equal(threads[0].unreadCount, 0);
  assert.equal(threads[0].archived, true);
});

