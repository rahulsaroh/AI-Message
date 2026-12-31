import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCallRoomFromPhone,
  buildCarrierSmsHref,
  extractPhoneDigits,
  isValidPhoneNumber,
  normalizePhoneNumber,
} from './phoneHelpers.ts';

test('normalizes phone numbers while preserving leading plus sign', () => {
  assert.equal(normalizePhoneNumber(' +1 (415) 555-0102 '), '+14155550102');
  assert.equal(normalizePhoneNumber('98765 43210'), '9876543210');
  assert.equal(normalizePhoneNumber('   '), '');
});

test('validates realistic phone numbers and rejects short codes or text', () => {
  assert.equal(isValidPhoneNumber('+1 415 555 0102'), true);
  assert.equal(isValidPhoneNumber('9876543210'), true);
  assert.equal(isValidPhoneNumber('12345'), false);
  assert.equal(isValidPhoneNumber('VK-HDFCBK'), false);
  assert.equal(isValidPhoneNumber('1234567890123456'), false);
});

test('builds deterministic room IDs and SMS links from phone numbers', () => {
  assert.equal(extractPhoneDigits('+91 98765-43210'), '919876543210');
  assert.equal(buildCallRoomFromPhone('+91 98765-43210'), 'postline-tel-919876543210');
  assert.equal(
    buildCarrierSmsHref('+1 415 555 0102', 'Join my call'),
    'sms:+14155550102?body=Join%20my%20call'
  );
});
