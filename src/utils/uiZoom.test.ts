import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_UI_SCALE,
  MAX_UI_SCALE,
  MIN_UI_SCALE,
  clampUiScale,
  computePinchScale,
  computeWheelScale,
  formatZoomPercent,
  getTouchDistance,
} from './uiZoom';

test('clampUiScale bounds scale within [0.8, 1.4] and guards invalid values', () => {
  assert.equal(clampUiScale(0.5), MIN_UI_SCALE);
  assert.equal(clampUiScale(2.0), MAX_UI_SCALE);
  assert.equal(clampUiScale(1.126), 1.13);
  assert.equal(clampUiScale(Number.NaN), DEFAULT_UI_SCALE);
  assert.equal(clampUiScale(-1), DEFAULT_UI_SCALE);
  assert.equal(clampUiScale(0), DEFAULT_UI_SCALE);
});

test('getTouchDistance and computePinchScale calculate proportional zoom safely', () => {
  assert.equal(getTouchDistance({ clientX: 0, clientY: 0 }, { clientX: 30, clientY: 40 }), 50);
  assert.equal(computePinchScale(1, 100, 125), 1.25);
  assert.equal(computePinchScale(1, 100, 80), 0.8);
  assert.equal(computePinchScale(1, 100, 20), MIN_UI_SCALE);
  assert.equal(computePinchScale(1, 100, 220), MAX_UI_SCALE);
  // Ignore tiny accidental finger distances to prevent sudden jumps
  assert.equal(computePinchScale(1.1, 5, 50), 1.1);
});

test('computeWheelScale zooms in on negative deltaY and out on positive deltaY', () => {
  assert.ok(computeWheelScale(1, -20) > 1);
  assert.ok(computeWheelScale(1, 20) < 1);
  assert.equal(computeWheelScale(1, 0), 1);
  assert.equal(computeWheelScale(MAX_UI_SCALE, -100), MAX_UI_SCALE);
  assert.equal(computeWheelScale(MIN_UI_SCALE, 100), MIN_UI_SCALE);
});

test('formatZoomPercent formats scale as rounded percentage string', () => {
  assert.equal(formatZoomPercent(1), '100%');
  assert.equal(formatZoomPercent(1.154), '115%');
  assert.equal(formatZoomPercent(0.7), '80%');
  assert.equal(formatZoomPercent(1.9), '140%');
});
