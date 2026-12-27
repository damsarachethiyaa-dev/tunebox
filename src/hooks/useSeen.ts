import { useEffect, useRef, useState } from 'react';

/** True from the first time the element is on (or close to) the screen */
export function useSeen<T extends Element>(margin = '80px') {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    const watcher = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { rootMargin: margin });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, [seen, margin]);
  return [ref, seen] as const;
}
