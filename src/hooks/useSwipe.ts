import type React from 'react';
import { useEffect, useRef } from 'react';

interface Swipes {
  left?: () => void;
  right?: () => void;
  up?: () => void;
  down?: () => void;
}
const FAR = 56;
const QUICK_MS = 700;
/** These use the finger themselves */
const BUSY = 'input, [role="slider"], .sleep-menu, .fs-lyrics, .queue-grip';

/** Quick swipes with one finger. Spread the result on the element that should feel them. */
export function useSwipe(swipes: Swipes) {
  const from = useRef<{ x: number; y: number; at: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent | TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0];
      from.current = e.touches.length === 1 && !(e.target as Element).closest(BUSY) ? { x, y, at: Date.now() } : null;
    },
    onTouchEnd: (e: React.TouchEvent | TouchEvent) => {
      const start = from.current;
      from.current = null;
      if (!start || Date.now() - start.at > QUICK_MS) return;
      const dx = e.changedTouches[0].clientX - start.x;
      const dy = e.changedTouches[0].clientY - start.y;
      const isSideways = Math.abs(dx) > Math.abs(dy) * 1.6;
      const isUpright = Math.abs(dy) > Math.abs(dx) * 1.6;
      const run = isSideways && Math.abs(dx) > FAR ? (dx < 0 ? swipes.left : swipes.right) : isUpright && Math.abs(dy) > FAR ? (dy < 0 ? swipes.up : swipes.down) : undefined;
      if (!run) return;
      // Not a tap as well
      e.preventDefault();
      run();
    },
    onTouchCancel: () => {
      from.current = null;
    },
  };
}

/** The same, for several elements that lie over each other, like the big player and YouTube's video on top of it */
export function useSwipeOn(selector: string, swipes: Swipes) {
  const swipe = useSwipe(swipes);
  const latest = useRef(swipe);
  latest.current = swipe;
  useEffect(() => {
    const start = (e: TouchEvent) => (e.target as Element).closest?.(selector) && latest.current.onTouchStart(e);
    const end = (e: TouchEvent) => latest.current.onTouchEnd(e);
    const cancel = () => latest.current.onTouchCancel();
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchend', end, { passive: false });
    window.addEventListener('touchcancel', cancel);
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', cancel);
    };
  }, [selector]);
}
