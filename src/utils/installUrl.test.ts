import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHARED_APP_URL, resolveInstallQrUrl, validateQrTargetUrl } from './installUrl';

test('uses shared HTTPS URL when running on localhost or loopback', () => {
  assert.equal(resolveInstallQrUrl('http://localhost:3000'), DEFAULT_SHARED_APP_URL);
  assert.equal(resolveInstallQrUrl('http://127.0.0.1:3000'), DEFAULT_SHARED_APP_URL);
  assert.equal(resolveInstallQrUrl(undefined), DEFAULT_SHARED_APP_URL);
});

test('preserves public HTTPS origin when deployed', () => {
  assert.equal(
    resolveInstallQrUrl('https://postline.example.com/inbox'),
    'https://postline.example.com'
  );
});

test('validates custom QR target URLs safely', () => {
  assert.equal(validateQrTargetUrl('https://example.com').valid, true);
  assert.equal(validateQrTargetUrl('javascript:alert(1)').valid, false);
  assert.equal(validateQrTargetUrl('not a url').valid, false);
  assert.equal(validateQrTargetUrl('').valid, false);
});
