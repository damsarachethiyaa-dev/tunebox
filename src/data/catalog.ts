import { mainArtist, nameKey, songKey, VERSION_WORDS } from './names';
import { guessRegion } from './regions';
import { EMPTY_COVER, formatTime, type Collection, type Track } from './types';

/**
 * Songs, albums and square covers of nearly all released music, from Apple's public catalogue
 * (iTunes Search API: free, no key, about 20 requests a minute, must link back to Apple Music).
 * It has no full songs, so these play through the matching YouTube video; see match.ts.
 */
const API = 'https://itunes.apple.com';
const PREFIX = 'ca-';
export const isCatalogId = (id: string): boolean => id.startsWith(PREFIX);
const numberOf = (id: string) => id.slice(PREFIX.length);

type Raw = Record<string, unknown>;
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

/** Many songs are only in the shop of the country they come from */
let homeStore = guessRegion();
export const setHomeStore = (region: string) => {
  homeStore = region;
};

async function ask(path: string, params: Record<string, string>): Promise<Raw[]> {
  const query = new URLSearchParams({ country: 'US', ...params });
  const res = await fetch(`${API}/${path}?${query}`, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`Catalogue answered ${res.status}`);
  // Sent as text/javascript, so read as text first
  const body = JSON.parse(await res.text()) as { results?: Raw[] };
  return body.results ?? [];
}

const art = (raw: Raw, size: number): string =>
  text(raw.artworkUrl100).replace(/\d+x\d+bb/, `${size}x${size}bb`) || EMPTY_COVER;

function toTrack(raw: Raw): Track | null {
  if (raw.wrapperType !== 'track' || raw.kind !== 'song') return null;
  const durationSec = Math.round(num(raw.trackTimeMillis) / 1000);
  const genre = text(raw.primaryGenreName);
  return {
    id: PREFIX + num(raw.trackId),
    source: 'youtube',
    title: text(raw.trackName),
    artist: text(raw.artistName),
    artistId: PREFIX + num(raw.artistId),
    coverUrl: art(raw, 600),
    thumbUrl: art(raw, 200),
    artUrl: art(raw, 1200),
    wide: false,
    album: text(raw.collectionName),
    albumId: raw.collectionId ? PREFIX + num(raw.collectionId) : '',
    explicit: raw.trackExplicitness === 'explicit',
    durationSec,
    durationStr: formatTime(durationSec),
    genre,
    genres: [genre].filter(Boolean),
    language: '',
    mood: '',
    plays: 0,
    likes: 0,
    released: text(raw.releaseDate),
    description: '',
    license: 'YouTube',
    copyright: text(raw.copyright),
    bpm: null,
    musicalKey: '',
    link: text(raw.trackViewUrl),
  };
}

const COMPILATION = /greatest|best of|the hits|curtain call|essential|anthology|collection|the singles/i;
export type ReleaseType = 'album' | 'single' | 'compilation';
export interface Release extends Collection {
  type: ReleaseType;
}

function toRelease(raw: Raw): Release | null {
  if (!raw.collectionId || !text(raw.collectionName)) return null;
  const full = text(raw.collectionName);
  const title = full.replace(/\s+-\s+(Single|EP)$/i, '');
  const trackCount = num(raw.trackCount);
  const type = / - (Single|EP)$/i.test(full) || trackCount <= 3 ? 'single' : COMPILATION.test(full) ? 'compilation' : 'album';
  return {
    id: PREFIX + num(raw.collectionId),
    kind: 'album',
    type,
    title,
    description: '',
    creator: text(raw.collectionArtistName) || text(raw.artistName),
    creatorId: PREFIX + num(raw.collectionArtistId ?? raw.artistId),
    coverUrl: art(raw, 600),
    thumbUrl: art(raw, 200),
    trackIds: [],
    trackCount,
    likes: 0,
    released: text(raw.releaseDate),
    link: text(raw.collectionViewUrl),
  };
}

const isThere = <T>(value: T | null): value is T => value !== null;
/** One of each song: clean, explicit and re-released versions are listed separately */
function once(tracks: Track[]): Track[] {
  const best = new Map<string, Track>();
  for (const t of tracks) {
    const key = songKey(t) + (/\b(live|remix|instrumental|acoustic)\b/i.exec(t.title)?.[0].toLowerCase() ?? '');
    const had = best.get(key);
    if (!had || (t.explicit && !had.explicit)) best.set(key, t);
  }
  return [...new Map([...best].map(([, t]) => [t.id, t])).values()];
}
function onceEach(releases: Release[]): Release[] {
  const seen = new Set<string>();
  return releases.filter((r) => {
    const key = `${nameKey(r.creator)}|${nameKey(r.title)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

interface FeedText {
  label?: string;
  attributes?: Record<string, string>;
}
type FeedEntry = Record<string, FeedText | FeedText[] | undefined>;

export const catalog = {
  /** The albums people in a country buy most */
  topAlbums: async (region: string): Promise<Release[]> => {
    const read = async (country: string) => {
      const res = await fetch(`${API}/${country.toLowerCase()}/rss/topalbums/limit=30/json`, { signal: AbortSignal.timeout(9000) });
      const body = JSON.parse(await res.text()) as { feed?: { entry?: FeedEntry[] } };
      return body.feed?.entry ?? [];
    };
    let entries = await read(region).catch(() => []);
    if (entries.length < 6) entries = await read('US');
    const one = (e: FeedEntry, key: string) => (Array.isArray(e[key]) ? e[key][e[key].length - 1] : e[key]);
    return entries.flatMap((e): Release[] => {
      const id = one(e, 'id')?.attributes?.['im:id'];
      const name = one(e, 'im:name')?.label;
      const picture = one(e, 'im:image')?.label ?? '';
      if (!id || !name) return [];
      const sized = (size: number) => picture.replace(/\d+x\d+bb/, `${size}x${size}bb`) || EMPTY_COVER;
      const trackCount = Number(one(e, 'im:itemCount')?.label ?? 0);
      return [{
        id: PREFIX + id, kind: 'album', type: trackCount <= 3 ? 'single' : 'album', title: name.replace(/\s+-\s+(Single|EP)$/i, ''), description: '',
        creator: one(e, 'im:artist')?.label ?? '', creatorId: '', coverUrl: sized(600), thumbUrl: sized(200), trackIds: [], trackCount, likes: 0,
        released: one(e, 'im:releaseDate')?.label ?? '', link: one(e, 'link')?.attributes?.href ?? '',
      }];
    });
  },

  search: async (query: string): Promise<{ tracks: Track[]; albums: Release[] }> => {
    const term = { term: query, entity: 'song', limit: '50' };
    let raws = await ask('search', term);
    if (raws.length < 5 && homeStore !== 'US') raws = [...(await ask('search', { ...term, country: homeStore }).catch(() => [])), ...raws];
    const all = raws.map(toTrack).filter(isThere);
    // A hit is on many albums, a cover version of it on one, so artists listed often move up
    const times = new Map<string, number>();
    const by = (t: Track) => nameKey(mainArtist(t.artist));
    all.forEach((t) => times.set(by(t), (times.get(by(t)) ?? 0) + 1));
    const place = new Map(all.map((t, i) => [t.id, i - 2 * Math.min(6, times.get(by(t))! - 1)]));
    const tracks = once(all).sort((a, b) => place.get(a.id)! - place.get(b.id)!);
    const isOther = (t: Track) => (t.title.match(VERSION_WORDS) ?? []).some((word) => !query.toLowerCase().includes(word.toLowerCase()));
    return {
      tracks: [...tracks.filter((t) => !isOther(t)), ...tracks.filter(isOther)],
      albums: onceEach(raws.map(toRelease).filter(isThere)).slice(0, 16),
    };
  },

  /** One look for a known song, in the shop of the listener's country or the big American one */
  find: async (query: string, shop: 'home' | 'US', isIt: (t: Track) => boolean): Promise<Track | undefined> => {
    const raws = await ask('search', { term: query, entity: 'song', limit: '25', country: shop === 'home' ? homeStore : 'US' });
    return raws.map(toTrack).filter(isThere).find(isIt);
  },

  tracksByIds: async (ids: string[]): Promise<Track[]> => {
    const from = async (wanted: string[], country: string) =>
      (await ask('lookup', { id: wanted.map(numberOf).join(','), entity: 'song', limit: '200', country }))
        .map(toTrack)
        .filter(isThere)
        .filter((t) => wanted.includes(t.id));
    const found = await from(ids, 'US');
    const missing = ids.filter((id) => !found.some((t) => t.id === id));
    return missing.length > 0 && homeStore !== 'US' ? [...found, ...(await from(missing, homeStore).catch(() => []))] : found;
  },
  collectionsByIds: async (ids: string[]): Promise<Collection[]> =>
    (await ask('lookup', { id: ids.map(numberOf).join(',') })).map(toRelease).filter(isThere),
  collectionTracks: async (id: string): Promise<Track[]> => {
    const raws = await ask('lookup', { id: numberOf(id), entity: 'song', limit: '200' });
    return raws
      .sort((a, b) => num(a.discNumber) - num(b.discNumber) || num(a.trackNumber) - num(b.trackNumber))
      .map(toTrack)
      .filter(isThere);
  },

  artistName: async (id: string): Promise<string> => text((await ask('lookup', { id: numberOf(id) }))[0]?.artistName),
  /** The catalogue's own ID for an artist, or null */
  findArtist: async (name: string): Promise<string | null> => {
    const raws = await ask('search', { term: name, entity: 'musicArtist', limit: '8' });
    const match = raws.find((r) => nameKey(text(r.artistName)) === nameKey(name));
    return match ? PREFIX + num(match.artistId) : null;
  },
  /** Up to 200, best known first */
  artistSongs: async (id: string): Promise<Track[]> =>
    once((await ask('lookup', { id: numberOf(id), entity: 'song', limit: '200' })).map(toTrack).filter(isThere)),
  artistReleases: async (id: string): Promise<Release[]> =>
    onceEach((await ask('lookup', { id: numberOf(id), entity: 'album', limit: '200' })).map(toRelease).filter(isThere)),
  /** Other artists' albums with this one on them */
  appearsOn: async (name: string, id: string): Promise<Release[]> => {
    const raws = await ask('search', { term: name, entity: 'song', limit: '200' });
    const key = nameKey(name);
    return onceEach(
      raws
        .filter((r) => PREFIX + num(r.artistId) !== id && nameKey(`${text(r.trackName)} ${text(r.artistName)}`).includes(key))
        .filter((r) => /feat|with|&|,|ft/i.test(`${text(r.trackName)} ${text(r.artistName)}`))
        .map(toRelease)
        .filter(isThere)
    ).slice(0, 14);
  },
};

/** Gives YouTube songs the real album covers, where the catalogue has the same song */
export function withCovers(tracks: Track[], songs: Track[]): Track[] {
  const byTitle = new Map<string, Track>();
  songs.forEach((s) => {
    const key = songKey({ title: s.title, artist: '' });
    if (!byTitle.has(key)) byTitle.set(key, s);
  });
  return tracks.map((t) => {
    const same = t.wide ? byTitle.get(songKey({ title: t.title, artist: '' })) : undefined;
    if (!same) return t;
    const { coverUrl, thumbUrl, artUrl, album, albumId, explicit } = same;
    return { ...t, coverUrl, thumbUrl, artUrl, album, albumId, explicit, wide: false };
  });
}
