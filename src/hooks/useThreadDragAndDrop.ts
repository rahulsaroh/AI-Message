import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { MessageCategory, MessageThread } from '../types';

export interface ActiveThreadDrag {
  thread: MessageThread;
  initialX: number;
  initialY: number;
  hoveredCategory: MessageCategory | null;
  phase: 'dragging' | 'absorbing' | 'canceling';
  absorbX?: number;
  absorbY?: number;
}

interface UseThreadDragAndDropOptions {
  enabled: boolean;
  onMoveThread: (threadId: string, category: MessageCategory) => void;
}

const MOUSE_DRAG_THRESHOLD_PX = 8;
const TOUCH_CANCEL_THRESHOLD_PX = 10;
const TOUCH_LONG_PRESS_MS = 230;

function findDropTargetAt(
  x: number,
  y: number
): { category: MessageCategory; rect: DOMRect } | null {
  if (typeof document === 'undefined' || !document.elementsFromPoint) return null;
  const elements = document.elementsFromPoint(x, y);
  for (const el of elements) {
    if (!(el instanceof Element)) continue;
    const zone = el.closest('[data-drop-category]');
    if (zone instanceof HTMLElement) {
      const cat = zone.dataset.dropCategory;
      if (cat) {
        return {
          category: cat as MessageCategory,
          rect: zone.getBoundingClientRect(),
        };
      }
    }
  }
  return null;
}

export function useThreadDragAndDrop({
  enabled,
  onMoveThread,
}: UseThreadDragAndDropOptions) {
  const [dragState, setDragState] = useState<ActiveThreadDrag | null>(null);
  const [recentDropCategory, setRecentDropCategory] = useState<MessageCategory | null>(null);

  const floatingCardRef = useRef<HTMLDivElement | null>(null);
  const onMoveRef = useRef(onMoveThread);
  const suppressClickRef = useRef(false);
  const pulseTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const sessionRef = useRef<{
    pointerId: number;
    pointerType: string;
    thread: MessageThread;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    active: boolean;
    hoveredCategory: MessageCategory | null;
    hoveredRect: DOMRect | null;
    tilt: number;
  } | null>(null);

  useEffect(() => {
    onMoveRef.current = onMoveThread;
  }, [onMoveThread]);

  const getCardCoords = useCallback((x: number, y: number, pointerType: string) => {
    const el = floatingCardRef.current;
    const width = el?.offsetWidth || 256;
    const height = el?.offsetHeight || 60;
    const halfW = width / 2;
    const halfH = height / 2;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const margin = 12;

    const isTouchOrNarrow = pointerType === 'touch' || vw < 768;
    let cx = x;
    let cy = y;
    if (isTouchOrNarrow) {
      // Float cleanly above the drop dock (if visible) or finger so every group tile stays unobstructed
      const dockEl =
        typeof document !== 'undefined' ? document.querySelector('[data-drop-dock="true"]') : null;
      const dockRect = dockEl instanceof HTMLElement ? dockEl.getBoundingClientRect() : null;
      const desiredY = dockRect ? Math.min(y - halfH - 42, dockRect.top - halfH - 12) : y - halfH - 42;
      cy = Math.max(halfH + margin, Math.min(vh - halfH - margin, desiredY));
      cx = Math.max(halfW + margin, Math.min(vw - halfW - margin, x));
    } else {
      // Offset right of the cursor so hovered sidebar folders stay 100% visible
      cx = x + halfW + 18;
      if (cx + halfW + margin > vw) {
        cx = x - halfW - 18;
      }
      cy = y - 10;
      cx = Math.max(halfW + margin, Math.min(vw - halfW - margin, cx));
      cy = Math.max(halfH + margin, Math.min(vh - halfH - margin, cy));
    }
    return { cx, cy };
  }, []);

  const applyCardTransform = useCallback(
    (x: number, y: number, tilt: number, scale = 1.03, opacity = 1, rawCenter = false) => {
      const el = floatingCardRef.current;
      if (!el) return;
      const pointerType = sessionRef.current?.pointerType || 'mouse';
      const { cx, cy } = rawCenter ? { cx: x, cy: y } : getCardCoords(x, y, pointerType);
      el.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%) rotate(${tilt.toFixed(2)}deg) scale(${scale})`;
      el.style.opacity = String(opacity);
    },
    [getCardCoords]
  );

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const triggerDropPulse = useCallback((category: MessageCategory) => {
    setRecentDropCategory(category);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setRecentDropCategory(null);
      pulseTimerRef.current = null;
    }, 560);
  }, []);

  const activateDrag = useCallback(
    (s: NonNullable<typeof sessionRef.current>) => {
      if (s.active) return;
      s.active = true;
      suppressClickRef.current = true;
      if (s.pointerType === 'touch' && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(18);
        } catch {
          // Ignore devices without vibration permission
        }
      }
      setDragState({
        thread: s.thread,
        initialX: s.lastX,
        initialY: s.lastY,
        hoveredCategory: null,
        phase: 'dragging',
      });
    },
    []
  );

  // Sync floating card position right after it mounts on drag start
  useEffect(() => {
    if (!dragState) return;
    if (dragState.phase === 'dragging' && sessionRef.current) {
      applyCardTransform(sessionRef.current.lastX, sessionRef.current.lastY, sessionRef.current.tilt, 1.03, 1);
    } else if (dragState.phase === 'absorbing' && dragState.absorbX !== undefined && dragState.absorbY !== undefined) {
      window.requestAnimationFrame(() => {
        applyCardTransform(dragState.absorbX!, dragState.absorbY!, 0, 0.42, 0, true);
      });
    } else if (dragState.phase === 'canceling') {
      window.requestAnimationFrame(() => {
        applyCardTransform(dragState.initialX, dragState.initialY, 0, 0.9, 0, true);
      });
    }
  }, [dragState, applyCardTransform]);

  useEffect(() => {
    if (!enabled) {
      clearLongPress();
      sessionRef.current = null;
      setDragState(null);
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      const s = sessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;

      const dxFromStart = e.clientX - s.startX;
      const dyFromStart = e.clientY - s.startY;
      const dist = Math.hypot(dxFromStart, dyFromStart);

      if (!s.active) {
        if (s.pointerType === 'touch') {
          if (dist > TOUCH_CANCEL_THRESHOLD_PX) {
            clearLongPress();
            sessionRef.current = null;
          }
          return;
        }
        if (dist >= MOUSE_DRAG_THRESHOLD_PX) {
          s.lastX = e.clientX;
          s.lastY = e.clientY;
          activateDrag(s);
        }
        return;
      }

      const vx = e.clientX - s.lastX;
      s.lastX = e.clientX;
      s.lastY = e.clientY;
      const targetTilt = Math.max(-3.5, Math.min(3.5, vx * 0.28));
      s.tilt = s.tilt * 0.65 + targetTilt * 0.35;

      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          const cur = sessionRef.current;
          if (!cur || !cur.active) return;
          applyCardTransform(cur.lastX, cur.lastY, cur.tilt, 1.03, 1);

          const hit = findDropTargetAt(cur.lastX, cur.lastY);
          const nextCat = hit ? hit.category : null;
          cur.hoveredRect = hit ? hit.rect : null;
          if (nextCat !== cur.hoveredCategory) {
            cur.hoveredCategory = nextCat;
            setDragState((prev) =>
              prev && prev.phase === 'dragging' ? { ...prev, hoveredCategory: nextCat } : prev
            );
          }
        });
      }
    };

    const handleTouchMovePreventScroll = (e: TouchEvent) => {
      if (sessionRef.current?.active) {
        e.preventDefault();
      }
    };

    const finishDrag = (e?: PointerEvent, cancelled = false) => {
      const s = sessionRef.current;
      clearLongPress();
      if (!s) return;
      if (e && e.pointerId !== s.pointerId) return;

      if (!s.active) {
        sessionRef.current = null;
        return;
      }

      const dropCat = !cancelled ? s.hoveredCategory : null;
      const dropRect = !cancelled ? s.hoveredRect : null;
      const threadId = s.thread.id;
      const currentCat = s.thread.category;
      const startX = s.startX;
      const startY = s.startY;
      sessionRef.current = null;

      if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current);

      if (dropCat && dropCat !== currentCat && dropRect) {
        const absorbX = dropRect.left + dropRect.width / 2;
        const absorbY = dropRect.top + dropRect.height / 2;
        onMoveRef.current(threadId, dropCat);
        triggerDropPulse(dropCat);
        setDragState((prev) =>
          prev
            ? {
                ...prev,
                phase: 'absorbing',
                hoveredCategory: dropCat,
                absorbX,
                absorbY,
              }
            : null
        );
        finishTimerRef.current = window.setTimeout(() => {
          setDragState(null);
          finishTimerRef.current = null;
        }, 210);
      } else {
        setDragState((prev) =>
          prev ? { ...prev, phase: 'canceling', initialX: startX, initialY: startY } : null
        );
        finishTimerRef.current = window.setTimeout(() => {
          setDragState(null);
          finishTimerRef.current = null;
        }, 180);
      }

      // Release click suppression right after the browser finishes dispatching click
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sessionRef.current?.active) {
        finishDrag(undefined, true);
      }
    };

    const handlePointerCancel = (e: PointerEvent) => finishDrag(e, true);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('touchmove', handleTouchMovePreventScroll, { passive: false });
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('touchmove', handleTouchMovePreventScroll);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, activateDrag, applyCardTransform, clearLongPress, triggerDropPulse]);

  useEffect(() => {
    return () => {
      clearLongPress();
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
      if (finishTimerRef.current !== null) window.clearTimeout(finishTimerRef.current);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [clearLongPress]);

  const getRowDragHandlers = useCallback(
    (thread: MessageThread) => ({
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (!enabled) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('input, select, textarea, a')) return;

        clearLongPress();
        const session = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          thread,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          active: false,
          hoveredCategory: null as MessageCategory | null,
          hoveredRect: null as DOMRect | null,
          tilt: 0,
        };
        sessionRef.current = session;

        if (e.pointerType === 'touch') {
          longPressTimerRef.current = window.setTimeout(() => {
            if (sessionRef.current === session) {
              activateDrag(session);
            }
          }, TOUCH_LONG_PRESS_MS);
        }
      },
    }),
    [enabled, activateDrag, clearLongPress]
  );

  const shouldSuppressClick = useCallback(() => suppressClickRef.current, []);

  return {
    dragState,
    recentDropCategory,
    floatingCardRef,
    getRowDragHandlers,
    shouldSuppressClick,
  };
}
