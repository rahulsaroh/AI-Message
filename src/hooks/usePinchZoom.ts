import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_UI_SCALE,
  applyRootZoom,
  clampUiScale,
  computePinchScale,
  computeWheelScale,
  getTouchDistance,
} from '../utils/uiZoom';

interface UsePinchZoomOptions {
  scale: number;
  enabled: boolean;
  onCommitScale: (nextScale: number) => void;
}

export function usePinchZoom({ scale, enabled, onCommitScale }: UsePinchZoomOptions) {
  const safeScale = clampUiScale(scale);
  const [liveScale, setLiveScale] = useState(safeScale);
  const [indicatorVisible, setIndicatorVisible] = useState(false);

  const scaleRef = useRef(safeScale);
  const onCommitRef = useRef(onCommitScale);
  const hideTimerRef = useRef<number | null>(null);
  const wheelCommitTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingScaleRef = useRef<number | null>(null);
  const pinchStateRef = useRef<{ active: boolean; startDist: number; startScale: number }>({
    active: false,
    startDist: 0,
    startScale: safeScale,
  });

  useEffect(() => {
    onCommitRef.current = onCommitScale;
  }, [onCommitScale]);

  useEffect(() => {
    scaleRef.current = safeScale;
    setLiveScale(safeScale);
    applyRootZoom(safeScale);
  }, [safeScale]);

  const scheduleHideIndicator = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setIndicatorVisible(false);
      hideTimerRef.current = null;
    }, 1150);
  }, []);

  const showLiveScale = useCallback(
    (next: number) => {
      const clamped = clampUiScale(next);
      scaleRef.current = clamped;
      pendingScaleRef.current = clamped;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          if (pendingScaleRef.current !== null) {
            const val = pendingScaleRef.current;
            pendingScaleRef.current = null;
            applyRootZoom(val);
            setLiveScale(val);
          }
        });
      }
      setIndicatorVisible(true);
    },
    []
  );

  useEffect(() => {
    if (!enabled) {
      pinchStateRef.current.active = false;
      return;
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dist = getTouchDistance(e.touches[0], e.touches[1]);
        if (dist >= 12) {
          pinchStateRef.current = {
            active: true,
            startDist: dist,
            startScale: scaleRef.current,
          };
          if (hideTimerRef.current !== null) {
            window.clearTimeout(hideTimerRef.current);
            hideTimerRef.current = null;
          }
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!pinchStateRef.current.active || e.touches.length !== 2) return;
      e.preventDefault();
      const dist = getTouchDistance(e.touches[0], e.touches[1]);
      const next = computePinchScale(
        pinchStateRef.current.startScale,
        pinchStateRef.current.startDist,
        dist
      );
      showLiveScale(next);
    };

    const finishPinch = () => {
      if (!pinchStateRef.current.active) return;
      pinchStateRef.current.active = false;
      const finalScale = clampUiScale(scaleRef.current);
      applyRootZoom(finalScale);
      setLiveScale(finalScale);
      onCommitRef.current(finalScale);
      scheduleHideIndicator();
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        finishPinch();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const next = computeWheelScale(scaleRef.current, e.deltaY);
      showLiveScale(next);
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
      wheelCommitTimerRef.current = window.setTimeout(() => {
        wheelCommitTimerRef.current = null;
        onCommitRef.current(clampUiScale(scaleRef.current));
        scheduleHideIndicator();
      }, 180);
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', finishPinch, { passive: true });
    window.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', finishPinch);
      window.removeEventListener('wheel', handleWheel);
    };
  }, [enabled, scheduleHideIndicator, showLiveScale]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (wheelCommitTimerRef.current !== null) window.clearTimeout(wheelCommitTimerRef.current);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const resetZoom = useCallback(() => {
    scaleRef.current = DEFAULT_UI_SCALE;
    applyRootZoom(DEFAULT_UI_SCALE);
    setLiveScale(DEFAULT_UI_SCALE);
    onCommitRef.current(DEFAULT_UI_SCALE);
    setIndicatorVisible(true);
    scheduleHideIndicator();
  }, [scheduleHideIndicator]);

  return {
    displayScale: liveScale,
    indicatorVisible,
    resetZoom,
  };
}
