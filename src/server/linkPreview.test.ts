import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBlockedIp,
  parseLinkPreviewHtml,
  validatePreviewUrlFormat,
} from './linkPreview';

test('isBlockedIp blocks loopback, private, link-local, metadata, and IPv6 local addresses', () => {
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.0.0.5'), true);
  assert.equal(isBlockedIp('172.16.1.1'), true);
  assert.equal(isBlockedIp('192.168.1.10'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('100.64.0.1'), true);
  assert.equal(isBlockedIp('0.0.0.0'), true);
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('fe80::1'), true);
  assert.equal(isBlockedIp('fc00::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIp('93.184.216.34'), false);
  assert.equal(isBlockedIp('8.8.8.8'), false);
});

test('validatePreviewUrlFormat rejects unsafe schemes, localhost, credentials, and private IPs', () => {
  assert.equal(validatePreviewUrlFormat('http://127.0.0.1:3000'), null);
  assert.equal(validatePreviewUrlFormat('http://localhost:8080/test'), null);
  assert.equal(validatePreviewUrlFormat('http://169.254.169.254/latest/meta-data'), null);
  assert.equal(validatePreviewUrlFormat('javascript:alert(1)'), null);
  assert.equal(validatePreviewUrlFormat('file:///etc/passwd'), null);
  assert.equal(validatePreviewUrlFormat('https://user:pass@example.com'), null);
  assert.equal(validatePreviewUrlFormat('http://router.local/admin'), null);
  assert.equal(validatePreviewUrlFormat('https://example.com/article')?.hostname, 'example.com');
});

test('parseLinkPreviewHtml extracts OpenGraph tags and decodes HTML entities safely', () => {
  const html = `
    <html>
      <head>
        <title>Fallback Title</title>
        <meta property="og:title" content="Postline &amp; Friends" />
        <meta property="og:description" content="Private messaging &quot;done right&quot;" />
        <meta property="og:site_name" content="Example Blog" />
        <meta property="og:image" content="/images/hero.jpg" />
      </head>
    </html>
  `;
  const parsed = parseLinkPreviewHtml(html, 'https://www.example.com/post');
  assert.equal(parsed.title, 'Postline & Friends');
  assert.equal(parsed.description, 'Private messaging "done right"');
  assert.equal(parsed.siteName, 'Example Blog');
  assert.equal(parsed.image, 'https://www.example.com/images/hero.jpg');
  assert.equal(parsed.hostname, 'example.com');
});
