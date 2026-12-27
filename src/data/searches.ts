import { useSyncExternalStore } from 'react';

/** What was searched for lately, on this device only */
const KEY = 'tunebox:searches';
const KEEP = 12;
const read = (): string[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((s): s is string => typeof s === 'string' && s.length > 1 && s.length < 80).slice(0, KEEP) : [];
  } catch {
    return [];
  }
};
let list = read();
const listeners = new Set<() => void>();
const change = (next: string[]) => {
  list = next;
  try {
    if (next.length > 0) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Full or blocked: they last until TuneBox is closed
  }
  listeners.forEach((notify) => notify());
};
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function rememberSearch(text: string) {
  const query = text.trim();
  if (query.length < 2 || query.length >= 80 || /^https?:/.test(query)) return;
  // "emin" on the way to "eminem" isn't a search of its own
  change([query, ...list.filter((s) => !same(s, query) && !query.toLowerCase().startsWith(s.toLowerCase()))].slice(0, KEEP));
}
export const forgetSearch = (text: string) => change(list.filter((s) => s !== text));
export const forgetSearches = () => change([]);
export const useSearches = (): string[] =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    () => list
  );
