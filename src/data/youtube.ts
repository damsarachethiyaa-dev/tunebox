import { loadFinds, saveFind } from '../storage';
import { guestsIn, languageOf, nameKey as squash } from './names';
import { EMPTY_COVER, formatTime, type Artist, type Track } from './types';

/**
 * Famous songs, through YouTube's official APIs: lists and search from the Data API, playback in
 * YouTube's own visible player (audio/youtubePlayer.ts). IDs are prefixed so they can't be
 * mistaken for Audius ones.
 *
 * Needs a free key, see YOUTUBE-SETUP.md. People add their own in Settings; a private build can have
 * one inside. Without a key, only pasted links work.
 */
const API = 'https://www.googleapis.com/youtube/v3';
const OWN_KEY = 'tunebox:youtube-key';
const ownKey = localStorage.getItem(OWN_KEY) ?? '';
export const hasOwnKey = ownKey !== '';
const KEY: string = ownKey || (import.meta.env.VITE_YOUTUBE_API_KEY ?? '');
export const hasYouTube = KEY !== '';

/** Used from the next start of the page on. '' takes it away. */
export function saveKey(key: string) {
  if (key) localStorage.setItem(OWN_KEY, key);
  else localStorage.removeItem(OWN_KEY);
}

/** Tries a key with the cheapest question there is. '' when it works, else what to do about it. */
export async function checkKey(key: string): Promise<string> {
  try {
    const res = await fetch(`${API}/i18nRegions?${new URLSearchParams({ part: 'id', key })}`, { signal: AbortSignal.timeout(15000) });
    if (res.ok) return '';
    const why = JSON.stringify(await res.json().catch(() => ''));
    if (/quota|rateLimit/i.test(why)) return '';
    if (/REFERRER|referer/i.test(why)) return `This key isn't allowed on this address yet. Add ${window.location.origin}/* to its websites in Google Cloud, wait five minutes and try again.`;
    if (/SERVICE_DISABLED|accessNotConfigured|API_KEY_SERVICE_BLOCKED/i.test(why)) return 'This key works, but YouTube Data API v3 is off for it. Press Enable in step 1, wait a few minutes and try again.';
    return "Google doesn't know this key. Copy it again, all of it.";
  } catch {
    return "Can't reach Google. Check your internet connection and try again.";
  }
}

const PREFIX = 'yt-';
export const isYouTubeId = (id: string): boolean => id.startsWith(PREFIX);
export const videoIdOf = (id: string): string => id.slice(PREFIX.length);

const MUSIC_CATEGORY = '10';
/** Smaller channels under a famous name are nearly always fans or strangers */
const KNOWN_ARTIST_MIN = 10_000;
/** Shorts and hour-long mixes aren't songs */
const SONG_MIN_SEC = 61;
const SONG_MAX_SEC = 15 * 60;

/** The free daily allowance is used up; it comes back at midnight Pacific time */
export class DailyLimitError extends Error {}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const count = (v: unknown): number => Number(v) || 0;

const request = async (path: string, params: Record<string, string>): Promise<Raw[]> => (await requestPage(path, params)).items;

async function requestPage(path: string, params: Record<string, string>): Promise<{ items: Raw[]; next: string }> {
  if (!KEY) throw new Error('No YouTube key');
  const query = new URLSearchParams({ ...params, key: KEY });
  const res = await fetch(`${API}/${path}?${query}`, { signal: AbortSignal.timeout(15000) });
  if (res.ok) {
    const body = obj(await res.json());
    return { items: list(body.items), next: text(body.nextPageToken) };
  }
  if (res.status === 403 || res.status === 429) {
    const reason = text(list(obj(obj(await res.json().catch(() => null)).error).errors)[0]?.reason);
    if (/quota|limit/i.test(reason)) throw new DailyLimitError('YouTube daily limit reached');
  }
  throw new Error(`YouTube answered ${res.status}`);
}

/** "PT1H2M3S" to seconds */
function toSeconds(iso: string): number {
  const [, h, m, s] = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso) ?? [];
  return count(h) * 3600 + count(m) * 60 + count(s);
}

/** Titles arrive as "Artist - Song (Official Video)" on channels called "ArtistVEVO" or "ArtistMusic" */
export function tidy(title: string, channel: string): { title: string; artist: string } {
  const plain = channel.replace(/\s*-\s*Topic$/i, '');
  const short = plain.replace(/VEVO$/, '').replace(/(?<=[\p{L}])(Music|Official|TV)$/u, '').trim();
  // "RodWaveVEVO" is Rod Wave
  const artist = (short === plain ? plain : short.replace(/(?<=\p{Ll})(?=\p{Lu})/gu, ' ')) || channel;
  const clean = title
    .replace(/\s*[([][^)\]]*\b(official|lyrics?|audio|video|visuali[sz]er|mv|hd|4k)\b[^)\]]*[)\]]/gi, '')
    .replace(/\s*\|\s*official.*$/i, '')
    .trim();
  const [first, ...rest] = clean.split(/\s+[-–—]\s+/);
  if (rest.length > 0 && squash(first) === squash(artist)) return { title: rest.join(' - '), artist: first };
  // "Eminem ft. Rihanna - The Monster"
  if (rest.length > 0 && squash(first).startsWith(squash(artist)) && guestsIn(first).length > 0) {
    return { title: `${rest.join(' - ')} ft. ${guestsIn(first).join(', ')}`, artist };
  }
  return { title: clean || title, artist };
}

function picture(thumbnails: unknown, sizes: string[]): string {
  const all = obj(thumbnails);
  return sizes.map((size) => text(obj(all[size]).url)).find(Boolean) ?? EMPTY_COVER;
}

/** YouTube files songs under Wikipedia pages; these are the ones that say something about style */
const STYLES: [RegExp, string][] = [
  [/hip_hop/i, 'Hip-Hop/Rap'],
  [/rhythm_and_blues|soul_music/i, 'R&B/Soul'],
  [/electronic/i, 'Electronic'],
  [/rock_music/i, 'Rock'],
  [/reggae/i, 'Reggae'],
  [/country/i, 'Country'],
  [/jazz/i, 'Jazz'],
  [/classical/i, 'Classical'],
  [/christian/i, 'Devotional'],
  [/latin/i, 'Latin'],
  [/independent/i, 'Alternative'],
  [/pop_music/i, 'Pop'],
  [/asia/i, 'Asian'],
];
function stylesOf(raw: Raw): string[] {
  const topics = obj(raw.topicDetails).topicCategories;
  const names = Array.isArray(topics) ? topics.map(text) : [];
  return STYLES.filter(([topic]) => names.some((name) => topic.test(name))).map(([, style]) => style);
}
/** "en-US" to "en"; YouTube's codes for "unknown" and "no words" to '' */
const spoken = (code: string) => (/^(und|zxx|mul|mis)/.test(code) ? '' : code.slice(0, 2).toLowerCase());

function toTrack(raw: Raw): Track | null {
  const videoId = text(raw.id);
  const snippet = obj(raw.snippet);
  const status = obj(raw.status);
  const stats = obj(raw.statistics);
  if (!videoId || status.embeddable === false || text(snippet.liveBroadcastContent) === 'live') return null;
  const durationSec = toSeconds(text(obj(raw.contentDetails).duration));
  const channel = text(snippet.channelTitle);
  // The last two have black bars above and below, which Cover cuts off
  const cover = picture(snippet.thumbnails, ['maxres', 'standard', 'high', 'medium']);
  const genres = stylesOf(raw);
  return {
    ...blank(videoId),
    ...tidy(text(snippet.title), channel),
    artistId: text(snippet.channelId) ? PREFIX + text(snippet.channelId) : '',
    coverUrl: cover,
    artUrl: cover,
    wide: true,
    isAudio: /\b(audio|visuali[sz]er|lyrics?)\b/i.test(text(snippet.title)) || /- Topic$/.test(channel),
    thumbUrl: picture(snippet.thumbnails, ['medium', 'default']),
    durationSec,
    durationStr: formatTime(durationSec),
    plays: count(stats.viewCount),
    likes: count(stats.likeCount),
    genre: genres.find((g) => g !== 'Asian') ?? '',
    genres,
    language: spoken(text(snippet.defaultAudioLanguage)) || languageOf(text(snippet.title)),
    released: text(snippet.publishedAt),
    description: text(snippet.description).slice(0, 1500),
    copyright: channel,
  };
}

const blank = (videoId: string): Track => ({
  id: PREFIX + videoId,
  source: 'youtube',
  title: 'YouTube video',
  artist: '',
  artistId: '',
  coverUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  artUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  wide: true,
  thumbUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
  durationSec: 0,
  durationStr: '',
  genre: '',
  genres: [],
  language: '',
  mood: '',
  plays: 0,
  likes: 0,
  released: '',
  description: '',
  license: 'YouTube',
  copyright: '',
  bpm: null,
  musicalKey: '',
  link: `https://www.youtube.com/watch?v=${videoId}`,
});

function toArtist(raw: Raw): Artist {
  const snippet = obj(raw.snippet);
  const stats = obj(raw.statistics);
  const banner = text(obj(obj(raw.brandingSettings).image).bannerExternalUrl);
  return {
    id: PREFIX + text(raw.id),
    source: 'youtube',
    name: tidy('', text(snippet.title)).artist,
    handle: text(snippet.customUrl),
    imageUrl: picture(snippet.thumbnails, ['high', 'medium', 'default']),
    bannerUrl: banner ? `${banner}=w1280` : '',
    followers: count(stats.subscriberCount),
    trackCount: count(stats.videoCount),
    verified: false,
    genres: stylesOf(raw),
    bio: text(snippet.description),
    location: '',
    link: `https://www.youtube.com/channel/${text(raw.id)}`,
  };
}
const CHANNEL_PARTS = 'snippet,statistics,brandingSettings,topicDetails';
const isMusicChannel = (raw: Raw) => {
  const topics = obj(raw.topicDetails).topicCategories;
  return Array.isArray(topics) && topics.some((topic) => /music/i.test(text(topic)));
};
const hasName = (artist: Artist, query: string) => squash(artist.name).includes(squash(query));

const isThere = <T>(value: T | null): value is T => value !== null;
const isSong = (t: Track) => t.durationSec >= SONG_MIN_SEC && t.durationSec <= SONG_MAX_SEC;
const VIDEO_PARTS = 'snippet,contentDetails,statistics,status,topicDetails';

async function videos(ids: string[]): Promise<Track[]> {
  if (ids.length === 0) return [];
  const items = await request('videos', { part: VIDEO_PARTS, id: ids.join(','), maxResults: '50' });
  const found = new Map(items.map(toTrack).filter(isThere).map((t) => [t.id, t]));
  return ids.flatMap((id) => found.get(PREFIX + id) ?? []);
}

/** Title and channel without a key, from the address YouTube gives sites for link previews */
async function preview(videoId: string): Promise<Track | null> {
  const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${watch}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  const info = obj(await res.json());
  return { ...blank(videoId), ...tidy(text(info.title), text(info.author_name)), copyright: text(info.author_name) };
}

/** The video in a pasted YouTube or YouTube Music link, or null */
export function videoInLink(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const id =
    host === 'youtu.be'
      ? url.pathname.slice(1)
      : host === 'youtube.com'
        ? (url.searchParams.get('v') ?? /^\/(?:shorts|embed|live)\/([^/]+)/.exec(url.pathname)?.[1])
        : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** The playlist in a pasted link, or null. Mixes (RD…) are made for one person, so others can't open them. */
export function playlistInLink(input: string): string | null {
  try {
    const url = new URL(input.trim());
    if (url.hostname.replace(/^(www|m|music)\./, '') !== 'youtube.com' && url.hostname !== 'youtu.be') return null;
    const id = url.searchParams.get('list') ?? '';
    return /^(PL|OLAK5uy_|UU|FL)[\w-]{10,}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export const youtube = {
  /** A playlist someone made public on YouTube, up to 200 songs. null when it's private or gone. */
  playlist: async (id: string): Promise<{ title: string; tracks: Track[] } | null> => {
    const [info] = await request('playlists', { part: 'snippet', id });
    const ids: string[] = [];
    let pageToken = '';
    for (let page = 0; page < 4; page++) {
      const { items, next } = await requestPage('playlistItems', { part: 'contentDetails', playlistId: id, maxResults: '50', ...(pageToken && { pageToken }) });
      ids.push(...items.map((i) => text(obj(i.contentDetails).videoId)).filter(Boolean));
      if (!next) break;
      pageToken = next;
    }
    if (ids.length === 0) return null;
    const batches = Array.from({ length: Math.ceil(ids.length / 50) }, (_, n) => videos(ids.slice(n * 50, n * 50 + 50)));
    return { title: text(obj(info?.snippet).title) || 'YouTube playlist', tracks: (await Promise.all(batches)).flat() };
  },

  /** YouTube's own Trending Music chart for a country */
  trending: async (region: string, limit = 50): Promise<Track[]> => {
    const items = await request('videos', {
      part: VIDEO_PARTS,
      chart: 'mostPopular',
      videoCategoryId: MUSIC_CATEGORY,
      regionCode: region,
      maxResults: String(limit),
    });
    return items.map(toTrack).filter(isThere).filter(isSong);
  },

  /**
   * The famous artist with this name, or null. Guesses the channel's @handle, which is one of the
   * 10,000 daily lookups each, instead of using up one of the 100 searches.
   */
  findArtist: async (query: string): Promise<Artist | null> => {
    const name = squash(query).replace(/\p{M}/gu, '');
    if (!hasYouTube || !/^[a-z0-9]{2,24}$/.test(name)) return null;
    const before = loadFinds('artist')[name];
    if (before) return before.ids.length > 0 ? ((await youtube.artistsByIds(before.ids.map((id) => PREFIX + id)))[0] ?? null) : null;
    const handles = [name, `${name}music`, `${name}official`, `official${name}`, `${name}vevo`];
    let allAnswered = true;
    const answers = await Promise.all(
      handles.map((forHandle) =>
        request('channels', { part: CHANNEL_PARTS, forHandle }).catch((): Raw[] => {
          allAnswered = false;
          return [];
        })
      )
    );
    const [best] = answers
      .flat()
      .filter(isMusicChannel)
      .map(toArtist)
      .filter((a) => a.followers >= KNOWN_ARTIST_MIN && hasName(a, name))
      .sort((a, b) => b.followers - a.followers);
    if (best || allAnswered) saveFind('artist', name, best ? [videoIdOf(best.id)] : []);
    return best ?? null;
  },

  /**
   * The artist a search was for: one with that name, or for a song title, the one whose name other
   * channels put in their titles ("Eminem - Lose Yourself" on a lyrics channel points to Eminem).
   */
  artistAmong: async (query: string, tracks: Track[]): Promise<Artist | null> => {
    const ids = [...new Set(tracks.map((t) => t.artistId))].filter(Boolean);
    const artists = ids.length > 0 ? await youtube.artistsByIds(ids) : [];
    const isCredited = (a: Artist) => {
      const name = squash(a.name);
      return name.length > 2 && tracks.filter((t) => t.artistId !== a.id && squash(t.title).includes(name)).length >= 2;
    };
    const [best] = artists
      .filter((a) => a.followers >= KNOWN_ARTIST_MIN && (hasName(a, query) || isCredited(a)))
      .sort((a, b) => b.followers - a.followers);
    return best ?? null;
  },

  /** Uses one of the 100 free searches a day, unless this browser asked the same thing lately */
  search: async (query: string): Promise<Track[]> => {
    const before = loadFinds('search')[query.toLowerCase()];
    if (before) return (await videos(before.ids)).filter(isSong);
    const items = await request('search', {
      part: 'id',
      type: 'video',
      videoCategoryId: MUSIC_CATEGORY,
      videoEmbeddable: 'true',
      maxResults: '25',
      q: query,
    });
    const ids = items.map((i) => text(obj(i.id).videoId)).filter(Boolean);
    saveFind('search', query.toLowerCase(), ids);
    return (await videos(ids)).filter(isSong);
  },

  tracksByIds: async (ids: string[]): Promise<Track[]> => {
    const videoIds = ids.map(videoIdOf);
    if (hasYouTube) return videos(videoIds);
    return (await Promise.all(videoIds.map((id) => preview(id).catch(() => null)))).filter(isThere);
  },

  artistsByIds: async (ids: string[]): Promise<Artist[]> => {
    if (!hasYouTube) return [];
    const items = await request('channels', {
      part: CHANNEL_PARTS,
      id: ids.map(videoIdOf).join(','),
      maxResults: '50',
    });
    return items.map(toArtist);
  },

  /** Everything full-length a channel has put out, newest first, up to 300 */
  uploads: async (artistId: string): Promise<Track[]> => {
    const ids: string[] = [];
    let pageToken = '';
    for (let page = 0; page < 6; page++) {
      const { items, next } = await requestPage('playlistItems', {
        part: 'contentDetails',
        playlistId: videoIdOf(artistId).replace(/^UC/, 'UULF'),
        maxResults: '50',
        ...(pageToken && { pageToken }),
      });
      ids.push(...items.map((i) => text(obj(i.contentDetails).videoId)).filter(Boolean));
      if (!next) break;
      pageToken = next;
    }
    const batches = Array.from({ length: Math.ceil(ids.length / 50) }, (_, n) => videos(ids.slice(n * 50, n * 50 + 50)));
    return (await Promise.all(batches)).flat().filter(isSong);
  },

  /**
   * A channel's videos live in playlists with the same ID but another start: UULP is its most
   * watched full-length videos, UULF its newest ones, and UU everything, short clips included.
   */
  artistTracks: async (artistId: string, sort: 'plays' | 'date' = 'plays', limit = 50): Promise<Track[]> => {
    if (!hasYouTube) return [];
    const from = (start: string) =>
      request('playlistItems', {
        part: 'contentDetails',
        playlistId: videoIdOf(artistId).replace(/^UC/, start),
        maxResults: '50',
      });
    const items = await from(sort === 'plays' ? 'UULP' : 'UULF').catch((error: unknown) => {
      if (error instanceof DailyLimitError) throw error;
      return from('UU');
    });
    const tracks = (await videos(items.map((i) => text(obj(i.contentDetails).videoId)).filter(Boolean))).filter(isSong);
    if (sort === 'plays') tracks.sort((a, b) => b.plays - a.plays);
    return tracks.slice(0, limit);
  },
};
