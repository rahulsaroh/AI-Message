import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecordingFilename,
  computeBothLayoutRects,
  computeCoverCrop,
  getExtensionForMimeType,
  pickSupportedRecordingMimeType,
} from './callRecordingHelpers.ts';

test('picks the highest-priority supported recording MIME type', () => {
  const webm = pickSupportedRecordingMimeType((m) => m === 'video/webm;codecs=vp8,opus' || m === 'video/webm');
  assert.equal(webm, 'video/webm;codecs=vp8,opus');

  const mp4 = pickSupportedRecordingMimeType((m) => m === 'video/mp4');
  assert.equal(mp4, 'video/mp4');

  const none = pickSupportedRecordingMimeType(() => false);
  assert.equal(none, '');
});

test('maps MIME type to file extension cleanly', () => {
  assert.equal(getExtensionForMimeType('video/mp4;codecs=avc1.42E01E,mp4a.40.2'), 'mp4');
  assert.equal(getExtensionForMimeType('video/webm;codecs=vp9,opus'), 'webm');
});

test('builds safe timestamped recording filenames', () => {
  const date = new Date(2026, 11, 30, 9, 5, 7);
  const name = buildRecordingFilename('Mom (Home)', 'both', 'video/webm;codecs=vp9,opus', date);
  assert.equal(name, 'postline-mom-home-both-2026-12-30-090507.webm');

  const mp4Name = buildRecordingFilename('Rohan', 'remote', 'video/mp4', date);
  assert.equal(mp4Name, 'postline-rohan-remote-2026-12-30-090507.mp4');
});

test('computes centered cover crop without stretching', () => {
  // Wide 16:9 source into square 1:1 target crops left and right equally
  const wide = computeCoverCrop(1600, 900, 500, 500);
  assert.equal(wide.sh, 900);
  assert.equal(wide.sw, 900);
  assert.equal(wide.sx, 350);
  assert.equal(wide.sy, 0);

  // Tall 9:16 phone camera into 16:9 landscape crops top and bottom equally
  const tall = computeCoverCrop(720, 1280, 1280, 720);
  assert.equal(tall.sw, 720);
  assert.equal(tall.sh, 405);
  assert.equal(tall.sx, 0);
  assert.equal(tall.sy, 437.5);
});

test('computes side-by-side and single-fill layout rects for combined recording', () => {
  const both = computeBothLayoutRects(1280, 720, true, true);
  assert.ok(both.remote && both.local);
  assert.equal(both.remote.x, 0);
  assert.equal(both.remote.w, 636);
  assert.equal(both.local.x, 644);
  assert.equal(both.local.w, 636);

  const remoteOnly = computeBothLayoutRects(1280, 720, true, false);
  assert.deepEqual(remoteOnly.remote, { x: 0, y: 0, w: 1280, h: 720 });
  assert.equal(remoteOnly.local, null);

  const localOnly = computeBothLayoutRects(1280, 720, false, true);
  assert.equal(localOnly.remote, null);
  assert.deepEqual(localOnly.local, { x: 0, y: 0, w: 1280, h: 720 });
});
