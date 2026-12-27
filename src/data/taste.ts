import type { PlayCount } from '../storage';
import { partOf } from './moment';
import { artistStore, trackStore } from './entities';
import { nameKey, songKey } from './names';
import type { Track } from './types';
import { isAudiusId } from './music';

/**
 * What someone likes, worked out on their own device from what they do here. Finishing songs,
 * liking, adding to playlists and following count for an artist, their genres and their language;
 * skipping early counts against. Old listening fades, so the picture follows changing taste.
 */
export interface Signals {
  history: PlayCount[];
  likedIds: string[];
  followedIds: string[];
  playlistTrackIds: string[];
  /** Marked "not for me" */
  hiddenIds: string[];
  hiddenArtistIds: string[];
}

export interface Taste {
  /** By name, so an artist's different channels count as one */
  artists: Map<string, { id: string; name: string; weight: number }>;
  genres: Map<string, number>;
  languages: Map<string, number>;
  heardAt: Map<string, number>;
  skipped: Set<string>;
  followed: Set<string>;
  /** Artists close to the favorites, by name, and which favorite that is */
  near: Map<string, string>;
  hidden: Set<string>;
  hiddenArtists: Set<string>;
  /** What gets played at this time of day */
  moment: { artists: Map<string, number>; genres: Map<string, number>; plays: number };
  /** Independent songs against famous ones, 0 to 1 */
  independent: number;
  /** How much there is to go on */
  strength: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HALF_LIFE_DAYS = 21;
const WEIGHT = { full: 3, start: 0.6, skip: 2.5, like: 4, playlist: 3, follow: 8 };
/** On nearly every song, so they say less about someone than the others do */
const BROAD = new Set(['Pop', 'Asian']);
const LOOK_BACK = 100;
/** Counted too, or one Sinhala song among ten unlabelled English ones would look like "only Sinhala" */
export const UNKNOWN_LANGUAGE = 'und';

const recentIds = (s: Signals) => ({
  history: s.history.slice(0, LOOK_BACK),
  liked: s.likedIds.slice(0, LOOK_BACK),
  playlist: s.playlistTrackIds.slice(0, LOOK_BACK),
});

/** Fetches the songs and artists the signals point to */
export async function loadSignals(s: Signals): Promise<void> {
  const { history, liked, playlist } = recentIds(s);
  await Promise.all([
    trackStore.load([...new Set([...history.map((h) => h.id), ...liked, ...playlist])]),
    artistStore.load([...s.followedIds, ...s.hiddenArtistIds]),
    trackStore.load(s.hiddenIds.slice(0, LOOK_BACK)),
  ]);
}

const bump = (map: Map<string, number>, key: string, by: number) => {
  if (key) map.set(key, (map.get(key) ?? 0) + by);
};

/** Counts a song towards a taste. Also used to lean one towards the song playing now. */
export function lean(taste: Taste, track: Track, by: number): void {
  const key = nameKey(track.artist);
  const known = taste.artists.get(key);
  taste.artists.set(key, { id: known?.id || track.artistId, name: known?.name ?? track.artist, weight: (known?.weight ?? 0) + by });
  track.genres.forEach((g) => bump(taste.genres, g, (by * (BROAD.has(g) ? 0.4 : 1)) / Math.sqrt(track.genres.length)));
  bump(taste.languages, track.language || UNKNOWN_LANGUAGE, by);
}

export function buildTaste(s: Signals, now = Date.now()): Taste {
  const taste: Taste = {
    artists: new Map(), genres: new Map(), languages: new Map(), heardAt: new Map(), skipped: new Set(), followed: new Set(),
    near: new Map(), hidden: new Set(), hiddenArtists: new Set(), moment: { artists: new Map(), genres: new Map(), plays: 0 }, independent: 0, strength: 0,
  };
  const { history, liked, playlist } = recentIds(s);
  const part = partOf(now);

  for (const h of history) {
    const track = trackStore.get(h.id);
    if (!track) continue;
    const fade = 0.5 ** ((now - h.last) / DAY_MS / HALF_LIFE_DAYS);
    const good = WEIGHT.full * Math.log2(1 + h.full) + WEIGHT.start * Math.log2(1 + h.count);
    lean(taste, track, (good - WEIGHT.skip * Math.min(h.skips, 3)) * fade);
    taste.strength += h.full * fade;
    // Songs from before this was counted: go by the last time only
    const nowPlays = h.parts.some(Boolean) ? h.parts[part] : Number(partOf(h.last) === part);
    if (nowPlays > 0) {
      const weight = Math.log2(1 + nowPlays) * fade;
      bump(taste.moment.artists, nameKey(track.artist), weight);
      track.genres.forEach((g) => bump(taste.moment.genres, g, weight * (BROAD.has(g) ? 0.3 : 1)));
      taste.moment.plays += nowPlays;
    }
    taste.heardAt.set(songKey(track), h.last);
    if (h.skips > h.full) taste.skipped.add(songKey(track));
  }
  for (const [ids, weight] of [[liked, WEIGHT.like], [playlist, WEIGHT.playlist]] as const) {
    for (const id of ids) {
      const track = trackStore.get(id);
      if (!track) continue;
      lean(taste, track, weight);
      taste.strength++;
    }
  }
  for (const id of s.hiddenIds) {
    const track = trackStore.get(id);
    if (!track) continue;
    lean(taste, track, -WEIGHT.like);
    taste.hidden.add(songKey(track));
  }
  for (const id of s.hiddenArtistIds) {
    const artist = artistStore.get(id);
    if (artist) taste.hiddenArtists.add(nameKey(artist.name));
  }
  for (const id of s.followedIds) {
    const artist = artistStore.get(id);
    if (!artist) continue;
    const key = nameKey(artist.name);
    const known = taste.artists.get(key);
    taste.artists.set(key, { id, name: artist.name, weight: (known?.weight ?? 0) + WEIGHT.follow });
    taste.followed.add(key);
    artist.genres.forEach((g) => bump(taste.genres, g, (WEIGHT.follow * (BROAD.has(g) ? 0.4 : 1)) / Math.sqrt(artist.genres.length)));
    taste.strength++;
  }
  const liking = [...taste.artists.values()].filter((a) => a.id && a.weight > 0);
  const total = liking.reduce((sum, a) => sum + a.weight, 0);
  const famous = liking.filter((a) => !isAudiusId(a.id)).reduce((sum, a) => sum + a.weight, 0);
  taste.independent = total > 0 ? 1 - famous / total : 0;
  return taste;
}

export const topArtists = (taste: Taste, limit: number) =>
  [...taste.artists.values()].filter((a) => a.id && a.weight > 0 && !taste.hiddenArtists.has(nameKey(a.name))).sort((a, b) => b.weight - a.weight).slice(0, limit);

/** Biggest first, as shares of the whole */
export function shares(map: Map<string, number>): [string, number][] {
  const liked = [...map].filter(([, weight]) => weight > 0).sort((a, b) => b[1] - a[1]);
  const total = liked.reduce((sum, [, weight]) => sum + weight, 0);
  return liked.map(([name, weight]) => [name, weight / total]);
}

/** Same number all day for the same song, so lists stay put but aren't the same tomorrow */
function dailyLuck(id: string, day: number): number {
  let h = day;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/** Puts songs in the order this person is likely to enjoy them */
export function rank(tracks: Track[], taste: Taste, now = Date.now()): Track[] {
  const most = (values: Iterable<number>) => Math.max(1, ...values);
  const topArtist = most([...taste.artists.values()].map((a) => a.weight));
  const topGenre = most(taste.genres.values());
  const topLanguage = most(taste.languages.values());
  const day = Math.floor(now / DAY_MS);
  // A few plays at this hour are a habit; one or two are chance
  const habit = Math.min(1, taste.moment.plays / 12);
  const momentArtist = most(taste.moment.artists.values());
  const momentGenre = most(taste.moment.genres.values());

  const score = (t: Track) => {
    const key = songKey(t);
    const artist = Math.max(-1, (taste.artists.get(nameKey(t.artist))?.weight ?? 0) / topArtist);
    const styles = t.genres.map((g) => Math.max(-1, (taste.genres.get(g) ?? 0) / topGenre));
    const genre = styles.length > 0 ? 0.6 * Math.max(...styles) + 0.4 * (styles.reduce((a, b) => a + b, 0) / styles.length) : 0;
    const language = Math.max(-1, (taste.languages.get(t.language || UNKNOWN_LANGUAGE) ?? 0) / topLanguage);
    const popularity = Math.min(1, Math.log10(t.plays + 1) / 9);
    const age = t.released ? now - Date.parse(t.released) : Infinity;
    const heard = taste.heardAt.get(key);
    const tired = heard === undefined ? 0 : Math.max(0, 1 - (now - heard) / (4 * DAY_MS));
    return (
      0.32 * artist + (taste.near.has(nameKey(t.artist)) ? 0.24 : 0) + 0.34 * genre + 0.2 * language + 0.12 * popularity + (age < 60 * DAY_MS ? 0.06 : 0) +
      habit * (0.12 * ((taste.moment.artists.get(nameKey(t.artist)) ?? 0) / momentArtist) + 0.1 * Math.max(0, ...t.genres.map((g) => (taste.moment.genres.get(g) ?? 0) / momentGenre))) +
      0.1 * dailyLuck(t.id, day) - 0.4 * tired - (taste.skipped.has(key) ? 0.8 : 0)
    );
  };
  const allowed = tracks.filter((t) => !taste.hidden.has(songKey(t)) && !taste.hiddenArtists.has(nameKey(t.artist)));
  const scored = new Map(allowed.map((t) => [t.id, score(t)]));
  return allowed.sort((a, b) => scored.get(b.id)! - scored.get(a.id)!);
}

/** Takes the best ones without letting an artist fill the list or play twice in a row */
export function mix(ranked: Track[], limit: number, perArtist = 2): Track[] {
  const count = new Map<string, number>();
  const songs = new Set<string>();
  const waiting = ranked.filter((t) => {
    const artist = nameKey(t.artist);
    const n = count.get(artist) ?? 0;
    if (n >= perArtist || songs.has(songKey(t))) return false;
    count.set(artist, n + 1);
    songs.add(songKey(t));
    return true;
  });
  const chosen: Track[] = [];
  while (chosen.length < limit && waiting.length > 0) {
    const last = chosen[chosen.length - 1]?.artist;
    const at = waiting.findIndex((t) => t.artist !== last);
    chosen.push(...waiting.splice(Math.max(0, at), 1));
  }
  return chosen;
}

/** The main reason a song was picked, in words */
export function whyThis(track: Track, taste: Taste): string {
  const key = nameKey(track.artist);
  if (taste.followed.has(key)) return `You follow ${track.artist}`;
  const near = taste.near.get(key);
  if (near) return `People who like ${near} play ${track.artist}`;
  if ((taste.artists.get(key)?.weight ?? 0) > 3) return `You keep coming back to ${track.artist}`;
  const style = shares(taste.genres).map(([name]) => name).find((name) => !BROAD.has(name) && track.genres.includes(name));
  if (style) return `Because you play a lot of ${style}`;
  if (track.released && Date.now() - Date.parse(track.released) < 45 * DAY_MS) return 'New, and close to what you like';
  return 'Popular with people who like your kind of music';
}
