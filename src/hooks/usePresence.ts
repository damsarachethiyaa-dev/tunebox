import { useEffect, useState } from 'react';

/**
 * Keeps something on screen while its closing animation plays.
 * `value` is what should be shown, or null/false when closed. The last shown value is
 * returned until `exitMs` has passed, with `closing` true so CSS can play the exit.
 */
export function usePresence<T>(value: T | null | false, exitMs: number) {
  const [shown, setShown] = useState<T | null>(value || null);
  const open = Boolean(value);

  useEffect(() => {
    if (value) {
      setShown(value);
      return;
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setShown(null), reduce ? 0 : exitMs);
    return () => window.clearTimeout(timer);
  }, [value, exitMs]);

  return { shown: value || shown, closing: !open && shown !== null };
}
