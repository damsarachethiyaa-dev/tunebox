import type { LibraryEntry, OwnPlaylist } from './data/types';

/** v2: ID numbers and settings only. Song details are looked up again each time (see audius.ts). */
const KEY = 'tunebox:v2';
/** The demo version kept made-up songs here; only settings are worth carrying over */
const OLD_KEY = 'tunebox:v1';

export type Saved = Record<string, unknown>;

export function loadSaved(): Saved {
  try {
    const current = localStorage.getItem(KEY);
    const parsed: unknown = JSON.parse(current ?? localStorage.getItem(OLD_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const saved = parsed as Saved;
    if (current) return saved;
    const { displayName, settings, volume, libraryWidth, panelWidth, libraryView } = saved;
    return { displayName, settings, volume, libraryWidth, panelWidth, libraryView };
  } catch {
    return {};
  }
}

export function writeSaved(data: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Storage is full or blocked (private window): the app still works, it just won't remember
  }
}

export function clearSaved(): void {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(OLD_KEY);
    localStorage.removeItem(SHIFTS_KEY);
    localStorage.removeItem(LYRIC_SIZE_KEY);
    localStorage.removeItem(LYRIC_VIEW_KEY);
    localStorage.removeItem(ALERTS_KEY);
    localStorage.removeItem(PHOTO_KEY);
    localStorage.removeItem(FACES_KEY);
    localStorage.removeItem('tunebox:youtube-key');
    localStorage.removeItem('tunebox:key-later');
    localStorage.removeItem('tunebox:searches');
    localStorage.removeItem('tunebox:update-later');
    Object.values(FINDS_KEY).forEach((key) => localStorage.removeItem(key));
  } catch {
    // Nothing was stored
  }
}

/* YouTube allows few searches a day, so what each one found (only the IDs) is kept for a week. */
type FindKind = 'search' | 'artist' | 'match' | 'cover' | 'photo';
const FINDS_KEY: Record<FindKind, string> = { search: 'tunebox:yt-searches', artist: 'tunebox:yt-artists', match: 'tunebox:yt-matches-2', cover: 'tunebox:covers-4', photo: 'tunebox:photos-3' };
const FINDS_MAX = 300;
const FINDS_MS = 7 * 24 * 60 * 60 * 1000;
type Finds = Record<string, { ids: string[]; at: number }>;

/** The last text read of each kind and what it said: reading 300 finds for every card on a page is slow */
const readFinds = new Map<FindKind, { text: string; finds: Finds }>();
export function loadFinds(kind: FindKind): Finds {
  try {
    const text = localStorage.getItem(FINDS_KEY[kind]) ?? '{}';
    const before = readFinds.get(kind);
    if (before?.text === text) return before.finds;
    const finds = checkFinds(JSON.parse(text));
    readFinds.set(kind, { text, finds });
    return finds;
  } catch {
    return {};
  }
}
function checkFinds(parsed: unknown): Finds {
  try {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed as Finds)
        .filter(([, found]) => found && typeof found.at === 'number' && Date.now() - found.at < FINDS_MS)
        .map(([query, found]) => [query, { ids: asIds(found.ids), at: found.at }])
    );
  } catch {
    return {};
  }
}

export function saveFind(kind: FindKind, query: string, ids: string[]): void {
  try {
    const newest = Object.entries({ ...loadFinds(kind), [query]: { ids, at: Date.now() } })
      .sort(([, a], [, b]) => b.at - a.at)
      .slice(0, FINDS_MAX);
    localStorage.setItem(FINDS_KEY[kind], JSON.stringify(Object.fromEntries(newest)));
  } catch {
    // Not remembered, so the same search counts again next time
  }
}

/* How far each song's lyrics were moved to fit its video, in seconds */
const SHIFTS_KEY = 'tunebox:lyric-timing';
const shifts = (): Record<string, number> => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SHIFTS_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
};
export const loadShift = (id: string): number => asNumber(shifts()[id], 0, -900, 900);
const shiftListeners = new Set<() => void>();
/** Tells the card and the lyrics page when a song's lyrics were moved */
export const onShift = (notify: () => void) => {
  shiftListeners.add(notify);
  return () => {
    shiftListeners.delete(notify);
  };
};
export const hasShift = (id: string): boolean => shifts()[id] !== undefined;
export function saveShift(id: string, sec: number): void {
  window.setTimeout(() => shiftListeners.forEach((notify) => notify()));
  try {
    localStorage.setItem(SHIFTS_KEY, JSON.stringify({ ...shifts(), [id]: sec }));
  } catch {
    // Only lasts until the page is closed
  }
}

const LYRIC_SIZE_KEY = 'tunebox:lyric-size';
export function loadLyricSize(): number {
  try {
    return asNumber(Number(localStorage.getItem(LYRIC_SIZE_KEY) ?? 1), 1, 0.6, 1.6);
  } catch {
    return 1;
  }
}
export function saveLyricSize(size: number): void {
  try {
    localStorage.setItem(LYRIC_SIZE_KEY, String(size));
  } catch {
    // Only lasts until the page is closed
  }
}

const LYRIC_VIEW_KEY = 'tunebox:lyric-view';
export function loadLyricView(): string {
  try {
    return localStorage.getItem(LYRIC_VIEW_KEY) ?? '';
  } catch {
    return '';
  }
}
export function saveLyricView(view: string): void {
  try {
    localStorage.setItem(LYRIC_VIEW_KEY, view);
  } catch {
    // Only lasts until the page is closed
  }
}

/* ---------- The best photo of each artist, by ID, for a week ---------- */
const FACES_KEY = 'tunebox:faces-2';
type Faces = Record<string, { url: string; at: number }>;
function faces(): Faces {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(FACES_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Faces) : {};
  } catch {
    return {};
  }
}
export function loadFace(id: string): string {
  const face = faces()[id];
  return face && typeof face.url === 'string' && /^https:\/\//.test(face.url) && Date.now() - face.at < FINDS_MS ? face.url : '';
}
export function saveFace(id: string, url: string): void {
  try {
    const newest = Object.entries({ ...faces(), [id]: { url, at: Date.now() } }).sort(([, a], [, b]) => b.at - a.at).slice(0, FINDS_MAX);
    localStorage.setItem(FACES_KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch {
    // Worked out again next time
  }
}

/* ---------- Alerts ---------- */
export interface Alert {
  id: string;
  kind: 'release' | 'pick';
  type: 'album' | 'single' | 'song';
  title: string;
  artist: string;
  artistId: string;
  picture: string;
  /** Why it was picked */
  text?: string;
  /** Set when it is one known song */
  trackId?: string;
  /** ISO date */
  released: string;
  read: boolean;
}
export interface SavedAlerts {
  items: Alert[];
  checkedAt: number;
  /** Artists looked at before, by ID */
  checked: string[];
  /** The day of the last suggestion */
  pickedOn: string;
}
const ALERTS_KEY = 'tunebox:alerts';
export function loadAlerts(): SavedAlerts {
  const empty: SavedAlerts = { items: [], checkedAt: 0, checked: [], pickedOn: '' };
  try {
    const raw = JSON.parse(localStorage.getItem(ALERTS_KEY) ?? '{}') as Partial<SavedAlerts> | null;
    if (!raw || typeof raw !== 'object') return empty;
    const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, 400) : '');
    const items = (Array.isArray(raw.items) ? raw.items : [])
      .filter((a) => a && typeof a.id === 'string' && !Number.isNaN(Date.parse(str(a.released))))
      .map((a): Alert => ({
        id: str(a.id), kind: a.kind === 'pick' ? 'pick' : 'release', type: asText(a.type, 'single', ['album', 'single', 'song']), title: str(a.title), artist: str(a.artist),
        artistId: str(a.artistId), picture: /^https:\/\//.test(str(a.picture)) ? str(a.picture) : '', text: str(a.text), trackId: asIds([a.trackId])[0], released: str(a.released), read: a.read === true,
      }));
    return { items: items.slice(0, 60), checkedAt: asNumber(raw.checkedAt, 0, 0, Number.MAX_SAFE_INTEGER), checked: asIds(raw.checked), pickedOn: str(raw.pickedOn) };
  } catch {
    return empty;
  }
}
export function saveAlerts(alerts: SavedAlerts): void {
  try {
    localStorage.setItem(ALERTS_KEY, JSON.stringify(alerts));
  } catch {
    // Looked up again next time
  }
}

/* ---------- Profile photo: a small copy, kept on this device ---------- */
const PHOTO_KEY = 'tunebox:photo';
export function loadPhoto(): string {
  try {
    const photo = localStorage.getItem(PHOTO_KEY) ?? '';
    return photo.startsWith('data:image/') ? photo : '';
  } catch {
    return '';
  }
}
/** False when there is no room for it */
export function savePhoto(photo: string): boolean {
  try {
    if (photo) localStorage.setItem(PHOTO_KEY, photo);
    else localStorage.removeItem(PHOTO_KEY);
    return true;
  } catch {
    return false;
  }
}

/* ---------- Backup ---------- */
const BACKUP = 'TuneBox backup';
export const makeBackup = (): string => JSON.stringify({ type: BACKUP, made: new Date().toISOString(), data: loadSaved(), photo: loadPhoto() });
/** Puts a backup back. False when the file isn't one. The page has to be reloaded after. */
export function restoreBackup(file: string): boolean {
  try {
    const backup = JSON.parse(file) as { type?: string; data?: Saved; photo?: string };
    if (backup?.type !== BACKUP || !backup.data || typeof backup.data !== 'object') return false;
    writeSaved(backup.data);
    if (typeof backup.photo === 'string' && /^data:image\/(webp|jpeg|png);/.test(backup.photo)) savePhoto(backup.photo);
    return true;
  } catch {
    return false;
  }
}

/* Saved data can be old or edited, so everything is checked before it is used. */
export const asText = <T extends string>(value: unknown, fallback: T, allowed?: readonly T[]): T =>
  typeof value === 'string' && (!allowed || allowed.includes(value as T)) ? (value as T) : fallback;

export const asFlag = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

export const asNumber = (value: unknown, fallback: number, min: number, max: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

const looksLikeId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,40}$/.test(id);
export const asIds = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter(looksLikeId))] : [];

export const asPlaylists = (value: unknown): OwnPlaylist[] =>
  Array.isArray(value)
    ? (value as OwnPlaylist[])
        .filter((pl) => pl && looksLikeId(pl.id) && typeof pl.title === 'string')
        .map((pl) => ({ id: pl.id, title: pl.title.slice(0, 80), trackIds: asIds(pl.trackIds) }))
    : [];

export const asLibrary = (value: unknown): LibraryEntry[] =>
  Array.isArray(value)
    ? (value as LibraryEntry[])
        .filter((e) => e && looksLikeId(e.id) && ['artist', 'playlist', 'album'].includes(e.kind))
        .map((e) => ({ id: e.id, kind: e.kind, addedAt: asNumber(e.addedAt, 0, 0, Number.MAX_SAFE_INTEGER) }))
    : [];

/** Artists, albums, playlists and mixes something was played from, newest first */
export interface Visit {
  key: string;
  at: number;
}
export const asVisits = (value: unknown): Visit[] =>
  Array.isArray(value)
    ? (value as Visit[]).filter((v) => v && typeof v.key === 'string' && /^(liked|(artist|album|playlist|mix):[\w-]{1,40})$/.test(v.key)).map((v) => ({ key: v.key, at: asNumber(v.at, 0, 0, Number.MAX_SAFE_INTEGER) })).slice(0, 20)
    : [];

export interface PlayCount {
  id: string;
  artistId: string;
  /** Times started */
  count: number;
  last: number;
  /** Times really listened to */
  full: number;
  /** Times left within seconds */
  skips: number;
  /** Times started at night, in the morning, afternoon and evening */
  parts: number[];
}
export const asHistory = (value: unknown): PlayCount[] =>
  Array.isArray(value)
    ? (value as PlayCount[])
        .filter((h) => h && looksLikeId(h.id) && looksLikeId(h.artistId))
        .map((h) => ({
          id: h.id,
          artistId: h.artistId,
          count: asNumber(h.count, 1, 1, 1e6),
          last: asNumber(h.last, 0, 0, Number.MAX_SAFE_INTEGER),
          full: asNumber(h.full, 0, 0, 1e6),
          skips: asNumber(h.skips, 0, 0, 1e6),
          parts: [0, 1, 2, 3].map((n) => asNumber(Array.isArray(h.parts) ? h.parts[n] : 0, 0, 0, 1e6)),
        }))
    : [];
