import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCallInviteUrl,
  buildCallRoomId,
  clampRange,
  extractRoomIdFromInput,
  formatCallDuration,
  formatCameraLabel,
  getNextCameraDevice,
  parseCallDeepLink,
  resolveCallApiBaseUrl,
  resolveCallWebSocketUrl,
} from './callHelpers';
import { DEFAULT_SHARED_APP_URL } from './installUrl';

test('formats call duration in mm:ss and hh:mm:ss', () => {
  assert.equal(formatCallDuration(0), '00:00');
  assert.equal(formatCallDuration(65), '01:05');
  assert.equal(formatCallDuration(3723), '01:02:03');
});

test('builds deterministic room IDs from thread names', () => {
  assert.equal(buildCallRoomId('Mom'), 'postline-mom');
  assert.equal(buildCallRoomId('Rohan Kulkarni'), 'postline-rohan-kulkarni');
});

test('parses call deep links and pasted invite URLs', () => {
  assert.deepEqual(parseCallDeepLink('?call=postline-abc123&mode=audio'), {
    roomId: 'postline-abc123',
    mode: 'audio',
  });
  assert.deepEqual(parseCallDeepLink('?call=postline-abc123'), {
    roomId: 'postline-abc123',
    mode: 'video',
  });
  assert.equal(parseCallDeepLink('?call=a'), null);
  assert.equal(
    extractRoomIdFromInput('https://postline.example.com/?call=postline-demo&mode=video'),
    'postline-demo'
  );
  assert.equal(extractRoomIdFromInput('postline-team-1'), 'postline-team-1');
});

test('builds invite URL using shared HTTPS origin when on localhost', () => {
  assert.equal(
    buildCallInviteUrl('postline-mom', 'video', 'http://localhost:3000'),
    `${DEFAULT_SHARED_APP_URL}/?call=postline-mom&mode=video`
  );
});

test('formats camera labels cleanly and cycles across multiple lenses', () => {
  assert.equal(formatCameraLabel('', 0), 'Camera 1');
  assert.equal(formatCameraLabel('FaceTime HD Camera (05ac:8514)', 0), 'FaceTime HD Camera');
  assert.equal(formatCameraLabel('Back Ultra Wide Camera', 2), 'Ultra-wide camera');
  assert.equal(formatCameraLabel('Back Telephoto Camera', 3), 'Telephoto camera');

  const cams = [
    { deviceId: 'front-1', label: 'Front Camera' },
    { deviceId: 'back-wide', label: 'Back Wide Camera' },
    { deviceId: 'back-ultra', label: 'Back Ultra Wide Camera' },
  ];
  assert.equal(getNextCameraDevice(cams, 'front-1')?.deviceId, 'back-wide');
  assert.equal(getNextCameraDevice(cams, 'back-wide')?.deviceId, 'back-ultra');
  assert.equal(getNextCameraDevice(cams, 'back-ultra')?.deviceId, 'front-1');
  assert.equal(getNextCameraDevice(cams, 'unknown')?.deviceId, 'back-wide');
  assert.equal(getNextCameraDevice([], null), null);
});

test('clamps zoom and focus values to device capability step and bounds', () => {
  assert.equal(clampRange(5, 1, 3, 0.1), 3);
  assert.equal(clampRange(0.2, 1, 3, 0.1), 1);
  assert.equal(clampRange(1.44, 1, 3, 0.1), 1.4);
});

test('resolves call signaling API and WebSocket URLs for web, mobile, and overrides', () => {
  assert.equal(
    resolveCallApiBaseUrl({ origin: 'https://chat.example.com' }),
    'https://chat.example.com'
  );
  assert.equal(
    resolveCallWebSocketUrl({ origin: 'https://chat.example.com' }),
    'wss://chat.example.com/ws/calls'
  );
  assert.equal(
    resolveCallWebSocketUrl({ origin: 'http://localhost:3000', isNative: false }),
    'ws://localhost:3000/ws/calls'
  );
  // Capacitor Android/iOS WebViews must fall back to the shared HTTPS server, not localhost
  assert.equal(
    resolveCallApiBaseUrl({ origin: 'https://localhost', isNative: true }),
    DEFAULT_SHARED_APP_URL
  );
  assert.equal(
    resolveCallWebSocketUrl({ origin: 'capacitor://localhost', isNative: true }),
    `${DEFAULT_SHARED_APP_URL.replace(/^https:/, 'wss:')}/ws/calls`
  );
  // Explicit VITE_CALL_SERVER_URL override works for both HTTP and WS schemes
  assert.equal(
    resolveCallWebSocketUrl({
      configuredUrl: 'https://signal.postline.app',
      origin: 'https://localhost',
      isNative: true,
    }),
    'wss://signal.postline.app/ws/calls'
  );
  assert.equal(
    resolveCallApiBaseUrl({
      configuredUrl: 'wss://signal.postline.app/ws/calls',
      origin: 'https://localhost',
      isNative: true,
    }),
    'https://signal.postline.app'
  );
});

