import { useEffect } from 'react';
import { nextImage } from '../data/audius';
import { EMPTY_COVER } from '../data/types';

const CHECK_MS = 1500;
const PATIENCE_MS = 5000;

/**
 * A picture server that is down often doesn't fail, it just never answers. Pictures on screen
 * that have waited too long are moved on to their next address.
 */
export function useStuckImages() {
  useEffect(() => {
    const waitingSince = new WeakMap<HTMLImageElement, { src: string; at: number }>();
    let shownAt = 0;
    const timer = window.setInterval(() => {
      const now = performance.now();
      // Browsers don't load pictures in a tab nobody is looking at, so that isn't being stuck
      if (document.hidden) {
        shownAt = now;
        return;
      }
      for (const img of Array.from(document.images)) {
        if (img.complete || !img.src) continue;
        const box = img.getBoundingClientRect();
        const onScreen = box.bottom > 0 && box.right > 0 && box.top < window.innerHeight && box.left < window.innerWidth;
        if (!onScreen) continue;
        const seen = waitingSince.get(img);
        if (seen?.src !== img.src) waitingSince.set(img, { src: img.src, at: now });
        else if (now - Math.max(seen.at, shownAt) > PATIENCE_MS) {
          const next = nextImage(img.src);
          // Nowhere else to get it: keep waiting for the real one instead of showing the logo
          if (next !== EMPTY_COVER) img.src = next;
        }
      }
    }, CHECK_MS);
    return () => window.clearInterval(timer);
  }, []);
}
