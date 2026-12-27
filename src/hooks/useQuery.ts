import { useCallback, useEffect, useState } from 'react';
import { recall, remember } from '../data/disk';

const FRESH_MS = 10 * 60 * 1000;
/** A service that was busy is asked again after this long, for as long as the page is open */
const AGAIN_MS = 20_000;
const cache = new Map<string, { data: unknown; at: number }>();
const inFlight = new Map<string, Promise<unknown>>();

function run<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const job = load()
    .then((data) => {
      cache.set(key, { data, at: Date.now() });
      remember(key, data);
      return data;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

const cached = <T>(key: string): T | undefined => {
  const hit = cache.get(key);
  return hit && Date.now() - hit.at < FRESH_MS ? (hit.data as T) : recall<T>(key);
};

/** The same, outside a component: from memory if it's fresh, else fetched */
export const fetchQuery = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const hit = cached<T>(key);
  return hit === undefined ? run(key, load) : Promise.resolve(hit);
};

export interface Query<T> {
  data: T | undefined;
  failed: boolean;
  retry: () => void;
}

/**
 * Loads something once and remembers it for ten minutes while the app is open, so going back
 * to a page shows it straight away. Pass a null key to wait.
 */
export function useQuery<T>(key: string | null, load: () => Promise<T>): Query<T> {
  const [state, setState] = useState<{ key: string | null; data?: T; failed: boolean }>({ key: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  // Not `??`: null is an answer too ("there isn't one"), and must not look like still loading
  const known = key === null ? undefined : cached<T>(key);
  const ready = known !== undefined ? known : key !== null && state.key === key ? state.data : undefined;

  useEffect(() => {
    if (key === null || cached(key) !== undefined) return;
    let current = true;
    run(key, load).then(
      (data) => current && setState({ key, data, failed: false }),
      () => current && setState({ key, failed: true })
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key identifies what `load` fetches
  }, [key, attempt]);

  const retry = useCallback(() => {
    setState({ key: null, failed: false });
    setAttempt((n) => n + 1);
  }, []);

  const failed = ready === undefined && state.key === key && state.failed;
  // The internet is back
  useEffect(() => {
    if (!failed) return;
    window.addEventListener('online', retry);
    // Quietly: what is on screen stays until there is an answer
    const timer = window.setInterval(() => {
      if (key === null || document.hidden) return;
      run(key, load).then((data) => setState((now) => (now.key === key ? { key, data, failed: false } : now)), () => undefined);
    }, AGAIN_MS);
    return () => {
      window.removeEventListener('online', retry);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key identifies what `load` fetches
  }, [failed, retry, key]);

  return { data: ready, failed, retry };
}
