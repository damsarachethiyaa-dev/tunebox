import { useSyncExternalStore } from 'react';
import { loadAlerts, saveAlerts, type Alert } from '../storage';
import { artistStore } from './entities';
import { audius } from './audius';
import { catalog } from './catalog';
import { deezer, deezerPicture } from './deezer';
import { catalogIdOf, isAudiusId } from './music';
import { nameKey, withoutOfficial } from './names';
import type { Artist } from './types';

/**
 * New music by the artists someone follows. There is no server, so TuneBox looks when it is
 * opened and every couple of hours while it stays open.
 */
const DAY_MS = 86_400_000;
const LOOK_AGAIN_MS = 2 * 60 * 60 * 1000;
/** On the first look, music from the last two weeks counts as new and the rest as already seen */
const FRESH_DAYS = 14;
const KEEP_DAYS = 60;
const KEEP = 60;
const ARTISTS = 60;

let state = loadAlerts();
/** What to slide in at the top of the screen */
let popups: Alert[] = [];
const listeners = new Set<() => void>();
const changed = (save = true) => {
  if (save) saveAlerts(state);
  listeners.forEach((notify) => notify());
};
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

export const useAlerts = (): Alert[] => useSyncExternalStore(subscribe, () => state.items);
export const usePopups = (): Alert[] => useSyncExternalStore(subscribe, () => popups);

export function markRead(id?: string): void {
  state = { ...state, items: state.items.map((a) => (id === undefined || a.id === id ? { ...a, read: true } : a)) };
  changed();
}
export function closePopup(id: string): void {
  popups = popups.filter((a) => a.id !== id);
  changed(false);
}
/** Nothing saved here should outlive "Delete my data" */
export function forgetAlerts(): void {
  state = { items: [], checkedAt: 0, checked: [], pickedOn: '' };
  popups = [];
  changed();
}

async function newBy(artist: Artist): Promise<Alert[]> {
  const base = { kind: 'release' as const, artist: withoutOfficial(artist.name), artistId: artist.id, read: false };
  const since = Date.now() - KEEP_DAYS * DAY_MS;
  const isRecent = (released: string) => Date.parse(released) > since && Date.parse(released) <= Date.now();
  if (isAudiusId(artist.id)) {
    const songs = await audius.artistTracks(artist.id, 'date', 6);
    // Their terms allow keeping only the ID, so the title is looked up again when shown
    return songs.filter((t) => isRecent(t.released)).map((t) => ({ ...base, id: `song:${t.id}`, trackId: t.id, title: '', artist: '', type: 'song', picture: '', released: t.released }));
  }
  const known = await deezer.artist(artist.name);
  const releases = known
    ? (await deezer.releases(known.id)).map((r) => ({ title: r.title, type: r.type, released: r.released, picture: r.cover ? deezerPicture('cover', r.cover) : '' }))
    : await catalogIdOf(artist).then(async (place) =>
        place ? (await catalog.artistReleases(place)).map((r) => ({ title: r.title, type: r.type === 'single' ? 'single' as const : 'album' as const, released: r.released, picture: r.coverUrl })) : []
      );
  return releases
    .filter((r) => isRecent(r.released))
    .slice(0, 8)
    .map((r) => ({ ...base, ...r, id: `release:${nameKey(artist.name)}:${nameKey(r.title)}` }));
}

let looking: Promise<Alert[]> | null = null;
/** Looks for new music. Gives back only what wasn't known before. */
export function lookForNew(followedIds: string[], force = false): Promise<Alert[]> {
  const ids = followedIds.slice(0, ARTISTS);
  const added = ids.filter((id) => !state.checked.includes(id));
  const isDue = force || Date.now() - state.checkedAt > LOOK_AGAIN_MS;
  if (ids.length === 0 || (!isDue && added.length === 0)) return Promise.resolve([]);
  looking ??= look(isDue ? ids : added, ids).finally(() => {
    looking = null;
  });
  return looking;
}
async function look(ids: string[], followed: string[]): Promise<Alert[]> {
  const artists = await artistStore.load(ids);
  const done: string[] = [];
  const found = (
    await Promise.all(
      artists.map((artist) =>
        newBy(artist).then(
          (list) => {
            done.push(artist.id);
            return list;
          },
          () => []
        )
      )
    )
  ).flat();
  const known = new Set(state.items.map((a) => a.id));
  const fresh = [...new Map(found.filter((a) => !known.has(a.id)).map((a) => [a.id, a])).values()].map((a) => ({
    ...a,
    // Old music by an artist just followed isn't news
    read: Date.now() - Date.parse(a.released) > FRESH_DAYS * DAY_MS,
  }));
  const items = [...fresh, ...state.items]
    .filter((a) => Date.now() - Date.parse(a.released) < KEEP_DAYS * DAY_MS)
    .sort((a, b) => b.released.localeCompare(a.released))
    .slice(0, KEEP);
  state = {
    ...state,
    items,
    checked: [...new Set([...state.checked, ...done])].filter((id) => followed.includes(id)),
    checkedAt: done.length > 0 ? Date.now() : state.checkedAt,
  };
  changed();
  return fresh.filter((a) => !a.read);
}

const today = () => new Date().toDateString();
export const wantsPick = () => state.pickedOn !== today();
/** One suggestion a day */
export function addPick(pick: { trackId: string; title: string; artist: string; artistId: string; picture: string; why: string }): Alert {
  const { why, ...song } = pick;
  // As above: for Audius songs only the ID is kept
  const shown = isAudiusId(pick.trackId) ? { ...song, title: '', artist: '', picture: '' } : song;
  const alert: Alert = { ...shown, id: `pick:${today()}`, kind: 'pick', type: 'song', text: why, released: new Date().toISOString(), read: false };
  state = { ...state, pickedOn: today(), items: [alert, ...state.items.filter((a) => a.kind !== 'pick')].slice(0, KEEP) };
  changed();
  return alert;
}

/** Slides in up to three, newest first */
export function popUp(alerts: Alert[]): void {
  if (alerts.length === 0) return;
  popups = [...alerts, ...popups].slice(0, 3);
  changed(false);
}
