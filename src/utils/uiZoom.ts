export const MIN_UI_SCALE = 0.8;
export const MAX_UI_SCALE = 1.4;
export const DEFAULT_UI_SCALE = 1;
export const UI_SCALE_STEP = 0.05;

export interface Point2D {
  clientX: number;
  clientY: number;
}

export function clampUiScale(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_UI_SCALE;
  const clamped = Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, value));
  return Math.round(clamped * 100) / 100;
}

export function getTouchDistance(a: Point2D, b: Point2D): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

export function computePinchScale(
  startScale: number,
  startDistance: number,
  currentDistance: number
): number {
  if (!Number.isFinite(startDistance) || startDistance < 12) {
    return clampUiScale(startScale);
  }
  if (!Number.isFinite(currentDistance) || currentDistance <= 0) {
    return clampUiScale(startScale);
  }
  return clampUiScale(startScale * (currentDistance / startDistance));
}

export function computeWheelScale(currentScale: number, deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return clampUiScale(currentScale);
  }
  // Trackpad pinch gestures emit small deltaY values while mouse wheel emits larger ones.
  const step = Math.min(0.08, Math.max(0.015, Math.abs(deltaY) * 0.002));
  const direction = deltaY < 0 ? 1 : -1;
  return clampUiScale(currentScale + direction * step);
}

export function formatZoomPercent(scale: number): string {
  return `${Math.round(clampUiScale(scale) * 100)}%`;
}

export function applyRootZoom(scale: number): void {
  if (typeof document === 'undefined') return;
  const clamped = clampUiScale(scale);
  document.documentElement.style.fontSize = `${(clamped * 100).toFixed(1)}%`;
}
