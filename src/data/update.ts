import { useSyncExternalStore } from 'react';
import { desktop } from '../desktop';

/** The Windows and Android apps look for a newer version on GitHub. The website is always the newest. */
const NEWEST = 'https://api.github.com/repos/damsarachethiyaa-dev/tunebox/releases/latest';
export const DOWNLOADS = 'https://damsarachethiyaa-dev.github.io/tunebox/#download';
export const VERSION = __APP_VERSION__;
const FIRST_MS = 6000;
const EVERY_MS = 6 * 60 * 60 * 1000;
const LATER = 'tunebox:update-later';

export interface Update {
  version: string;
  url: string;
}
let found: Update | null = null;
const listeners = new Set<() => void>();

/** Is 1.10.0 newer than 1.9.2? */
export function isNewer(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

async function look() {
  try {
    const res = await fetch(NEWEST, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return;
    const { tag_name, assets } = (await res.json()) as { tag_name?: string; assets?: { name: string; browser_download_url: string }[] };
    const version = String(tag_name ?? '').replace(/^v/, '');
    const url = assets?.find((a) => (desktop?.phone ? /\.apk$/ : /Setup\.exe$/).test(a.name))?.browser_download_url ?? '';
    if (!/^\d+\.\d+\.\d+$/.test(version) || !url.startsWith('https://github.com/') || !isNewer(version, VERSION)) return;
    found = { version, url };
    listeners.forEach((notify) => notify());
  } catch {
    // Offline or GitHub is busy; there is a next time
  }
}
if (desktop) {
  window.setTimeout(() => void look(), FIRST_MS);
  window.setInterval(() => void look(), EVERY_MS);
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};
export const useUpdate = (): Update | null => useSyncExternalStore(subscribe, () => found);
export const isPutOff = (version: string) => localStorage.getItem(LATER) === version;
export const putOff = (version: string) => localStorage.setItem(LATER, version);
