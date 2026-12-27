import { useSyncExternalStore } from 'react';

/**
 * Song position, kept outside the app state on purpose: it changes every second, and
 * only the few components that show it should redraw when it does.
 */
let seconds = 0;
const listeners = new Set<() => void>();

export const progress = {
  get: () => seconds,
  set(next: number) {
    if (next === seconds) return;
    seconds = next;
    listeners.forEach((notify) => notify());
  },
  subscribe(notify: () => void) {
    listeners.add(notify);
    return () => {
      listeners.delete(notify);
    };
  },
};

export const useProgress = (): number => useSyncExternalStore(progress.subscribe, progress.get);
