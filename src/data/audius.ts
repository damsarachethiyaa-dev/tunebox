import { languageOf } from './names';
import { EMPTY_COVER, formatTime, type Artist, type Collection, type Track } from './types';

/**
 * Everything TuneBox knows about music comes from Audius (https://docs.audius.co).
 *
 * Their terms allow keeping this information only while the app is open, so nothing here is
 * written to the device; storage.ts saves ID numbers and we look the rest up again.
 */
const API = 'https://api.audius.co/v1';

/** Optional key from https://api.audius.co/plans, for higher limits on a public launch */
const API_KEY: string = import.meta.env.VITE_AUDIUS_API_KEY ?? '';

/* ------------------------------------------------------------------ Requests
   Audius allows about 10 requests a second, so they go out a few at a time. */
const MAX_AT_ONCE = 4;
const MIN_GAP_MS = 120;
const RETRIES = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const waiting: (() => void)[] = [];
let active = 0;
let nextSlot = 0;

async function takeTurn(): Promise<void> {
  if (active >= MAX_AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  const now = Date.now();
  nextSlot = Math.max(now, nextSlot + MIN_GAP_MS);
  if (nextSlot > now) await sleep(nextSlot - now);
}

function endTurn(): void {
  active--;
  waiting.shift()?.();
}

type Params = Record<string, string | number | string[] | undefined>;

async function request(path: string, params: Params = {}): Promise<unknown> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, String(item));
  }
  if (API_KEY) query.set('api_key', API_KEY);
  const url = `${API}${path}${query.size > 0 ? `?${query}` : ''}`;

  for (let attempt = 0; ; attempt++) {
    await takeTurn();
    let retry = false;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (res.ok) return ((await res.json()) as { data: unknown }).data;
      if (res.status === 404 || res.status === 400) return null;
      retry = res.status === 429 || res.status >= 500;
      if (!retry || attempt >= RETRIES) throw new Error(`Audius answered ${res.status}`);
    } catch (error) {
      if (!retry && attempt >= 1) throw error;
    } finally {
      endTurn();
    }
    await sleep(900 * (attempt + 1));
  }
}

/* ------------------------------------------------------------------- Mapping
   Only what we use is read, and everything is allowed to be missing. */
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const pageLink = (path: string) => (path ? `https://audius.co${path}` : 'https://audius.co');

/** For each picture address, the next one to try if it doesn't load */
const nextAddress = new Map<string, string>();
/** Pictures are copied across volunteer-run servers, some slow or gone; this one has been dependable */
const PREFERRED_HOST = 'https://v.monophonic.digital';
export const nextImage = (failed: string): string => nextAddress.get(failed) ?? EMPTY_COVER;

function picture(source: unknown, size: string): string {
  const art = obj(source);
  const url = text(art[size]);
  if (!url) return '';
  const mirrors = Array.isArray(art.mirrors) ? art.mirrors.map(text).filter(Boolean) : [];
  const alternatives = mirrors.flatMap((host) => {
    try {
      return [new URL(new URL(url).pathname, host).href];
    } catch {
      return [];
    }
  });
  const isPreferred = (address: string) => address.startsWith(PREFERRED_HOST);
  const all = [...new Set([url, ...alternatives])];
  const chain = [...all.filter(isPreferred), ...all.filter((address) => !isPreferred(address))];
  chain.slice(1).forEach((address, i) => nextAddress.set(chain[i], address));
  return chain[0];
}

/** For each picture address, the same picture in the other sizes there are */
const sizes = new Map<string, [number, string][]>();
/** Small, normal and big, each falling back to the nearest there is */
function art(source: unknown): { thumb: string; cover: string; big: string } {
  const all = [150, 480, 1000].flatMap((size): [number, string][] => {
    const address = picture(source, `${size}x${size}`);
    return address ? [[size, address]] : [];
  });
  all.forEach(([, address]) => sizes.set(address, all));
  const pick = (at: number) => (all[Math.min(at, all.length - 1)] ?? [0, EMPTY_COVER])[1];
  return { thumb: pick(0), cover: pick(1), big: pick(2) };
}
export function audiusSize(url: string, wanted: number): string {
  const all = sizes.get(url);
  return all ? (all.find(([size]) => size >= wanted) ?? all[all.length - 1])[1] : url;
}

function toTrack(raw: Raw): Track | null {
  const user = obj(raw.user);
  const id = text(raw.id);
  const playable =
    raw.is_streamable !== false &&
    raw.is_available !== false &&
    !raw.is_delete &&
    !raw.is_unlisted &&
    !raw.is_stream_gated &&
    obj(raw.access).stream !== false;
  if (!id || !playable) return null;
  const durationSec = num(raw.duration);
  return {
    id,
    source: 'audius',
    title: text(raw.title) || 'Untitled',
    artist: text(user.name) || text(user.handle) || 'Unknown artist',
    artistId: text(user.id) || text(raw.user_id),
    coverUrl: art(raw.artwork).cover,
    thumbUrl: art(raw.artwork).thumb,
    artUrl: art(raw.artwork).big,
    durationSec,
    durationStr: formatTime(durationSec),
    genre: text(raw.genre),
    wide: false,
    genres: [text(raw.genre)].filter(Boolean),
    language: languageOf(text(raw.title)),
    mood: text(raw.mood),
    plays: num(raw.play_count),
    likes: num(raw.favorite_count),
    released: text(raw.release_date) || text(raw.created_at),
    description: text(raw.description),
    license: text(raw.license),
    copyright: text(obj(raw.copyright_line).text),
    bpm: num(raw.bpm) || null,
    musicalKey: text(raw.musical_key),
    link: pageLink(text(raw.permalink)),
  };
}

function toArtist(raw: Raw): Artist | null {
  const id = text(raw.id);
  if (!id || raw.is_deactivated === true) return null;
  const handle = text(raw.handle);
  return {
    id,
    source: 'audius',
    name: text(raw.name) || handle || 'Unknown artist',
    handle,
    imageUrl: art(raw.profile_picture).cover,
    bannerUrl: picture(raw.cover_photo, '2000x') || picture(raw.cover_photo, '640x'),
    followers: num(raw.follower_count),
    trackCount: num(raw.track_count),
    verified: raw.is_verified === true,
    genres: [],
    bio: text(raw.bio),
    location: text(raw.location),
    link: pageLink(handle ? `/${handle}` : ''),
  };
}

function toCollection(raw: Raw): Collection | null {
  const id = text(raw.id);
  if (!id || raw.is_delete || raw.is_private || raw.is_stream_gated) return null;
  const user = obj(raw.user);
  const contents = list(raw.playlist_contents);
  return {
    id,
    kind: raw.is_album ? 'album' : 'playlist',
    title: text(raw.playlist_name) || 'Untitled',
    description: text(raw.description),
    creator: text(user.name) || text(user.handle),
    creatorId: text(user.id) || text(raw.user_id),
    coverUrl: art(raw.artwork).cover,
    thumbUrl: art(raw.artwork).thumb,
    trackIds: contents.map((c) => text(c.track_id)).filter(Boolean),
    trackCount: num(raw.track_count) || contents.length,
    likes: num(raw.favorite_count),
    released: text(raw.release_date) || text(raw.created_at),
    link: pageLink(text(raw.permalink)),
  };
}

const isThere = <T>(value: T | null): value is T => value !== null;
const toTracks = (data: unknown): Track[] => list(data).map(toTrack).filter(isThere);
const toArtists = (data: unknown): Artist[] => list(data).map(toArtist).filter(isThere);
const toCollections = (data: unknown): Collection[] => list(data).map(toCollection).filter(isThere);
const first = (data: unknown): Raw | null => {
  const raw = Array.isArray(data) ? data[0] : data;
  return raw ? obj(raw) : null;
};

/* ------------------------------------------------------------------- Lookups */
export function streamUrl(trackId: string, retry = 0): string {
  const query = new URLSearchParams();
  if (API_KEY) query.set('api_key', API_KEY);
  // A new address makes the browser ask again, and Audius may pick another server
  if (retry > 0) query.set('retry', String(retry));
  return `${API}/tracks/${encodeURIComponent(trackId)}/stream${query.size > 0 ? `?${query}` : ''}`;
}

/** Anything longer is a DJ set or a podcast rather than a song */
const SONG_MAX_SEC = 12 * 60;
export const onlySongs = (tracks: Track[]): Track[] => tracks.filter((t) => t.durationSec <= SONG_MAX_SEC);

export type Period = 'week' | 'month' | 'allTime';

export const audius = {
  trending: async (genre?: string, limit = 40, time: Period = 'week') =>
    toTracks(await request('/tracks/trending', { genre, limit, time })),
  rising: async (limit = 40) => toTracks(await request('/tracks/trending/underground', { limit })),
  trendingCollections: async (type: 'playlist' | 'album', limit = 20) =>
    toCollections(await request('/playlists/trending', { type, limit, time: 'month' })).filter(
      (c) => c.kind === type && c.trackCount > 1
    ),
  topArtists: async (genre?: string, limit = 20) =>
    toArtists(
      genre
        ? await request('/users/genre/top', { genre, limit })
        : await request('/users/top', { limit: limit + 1 })
    ).filter((a) => a.trackCount > 0 && a.handle !== 'Audius'),

  tracksByIds: async (ids: string[]) => toTracks(await request('/tracks', { id: ids })),
  artistsByIds: async (ids: string[]) => toArtists(await request('/users', { id: ids })),
  collectionsByIds: async (ids: string[]) => toCollections(await request('/playlists', { id: ids })),

  collectionTracks: async (id: string) => toTracks(await request(`/playlists/${encodeURIComponent(id)}/tracks`)),
  artist: async (id: string) => {
    const raw = first(await request(`/users/${encodeURIComponent(id)}`));
    return raw ? toArtist(raw) : null;
  },
  artistTracks: async (id: string, sort: 'plays' | 'date' = 'plays', limit = 50) => {
    const tracks = toTracks(await request(`/users/${encodeURIComponent(id)}/tracks`, { sort, limit }));
    // Asked for by plays, but not reliably returned that way
    return sort === 'plays' ? tracks.sort((a, b) => b.plays - a.plays) : tracks;
  },
  artistCollections: async (id: string, kind: 'albums' | 'playlists') =>
    toCollections(await request(`/users/${encodeURIComponent(id)}/${kind}`, { limit: 30 })).filter(
      (c) => c.trackCount > 0
    ),
  relatedArtists: async (id: string) =>
    toArtists(await request(`/users/${encodeURIComponent(id)}/related`, { limit: 12 })),

  search: async (query: string, limit = 30) => {
    const found = obj(await request('/search/full', { query, limit }));
    return {
      tracks: toTracks(found.tracks),
      artists: toArtists(found.users),
      albums: toCollections(found.albums),
      playlists: toCollections(found.playlists),
    };
  },
};
