import { fetchQuery } from '../hooks/useQuery';
import { loadFinds, saveFind } from '../storage';
import { catalog } from './catalog';
import { trackStore } from './entities';
import { likeness, mainArtist, nameKey, plainTitle, VERSION_WORDS } from './names';
import type { Track } from './types';
import { DailyLimitError, videoIdOf, youtube } from './youtube';

/** The recording from the album, or the music video; set in Settings */
export type SongVersion = 'album' | 'video';
let version: SongVersion = 'album';
export const setSongVersion = (wanted: SongVersion) => {
  version = wanted;
};
/** Each version is remembered on its own */
const savedAs = (id: string) => (version === 'video' ? `${id}:video` : id);

const versionsIn = (title: string) => new Set((title.match(VERSION_WORDS) ?? []).map((v) => v.toLowerCase()));

/** The videos that are this song, best first */
function pick(song: Track, videos: Track[]): Track[] {
  const title = nameKey(plainTitle(song.title));
  const artist = nameKey(mainArtist(song.artist));
  const wanted = versionsIn(song.title);
  const scored = videos.flatMap((video) => {
    const name = nameKey(video.title);
    const same = likeness(title, name);
    if (!title || same < 0.75) return [];
    const byArtist = nameKey(video.artist).includes(artist);
    if (!byArtist && likeness(artist, name) < 0.75) return [];
    const off = Math.abs(video.durationSec - song.durationSec);
    const wantsVideo = version === 'video';
    let score = (off <= 3 ? 4 : off <= 12 ? 2 : off <= 40 ? 0 : -3) * (wantsVideo ? 0.5 : 1) - (1 - same) * 6;
    if (byArtist) score += 2;
    // The same recording as the album, so lyrics line up to the word
    if (off <= 2) score += 1.5;
    if (wantsVideo) score += video.isAudio ? -3 : 2;
    else if (video.isAudio && off <= 3) score += 2.5;
    versionsIn(video.title).forEach((v) => !wanted.has(v) && (score -= 5));
    wanted.forEach((v) => !versionsIn(video.title).has(v) && (score -= 2));
    score += Math.log10(video.plays + 1) * 0.25;
    return [{ video, score }];
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).map((s) => s.video);
}

const working = new Map<string, Promise<string[]>>();

/**
 * YouTube IDs that play a catalogue song, best first. Looks through the artist's own best-known
 * videos before spending one of the 100 daily searches, and remembers what it found for a week.
 */
export function videosFor(id: string): Promise<string[]> {
  const running = working.get(savedAs(id));
  if (running) return running;
  const name = savedAs(id);
  const job = find(id).finally(() => working.delete(name));
  working.set(name, job);
  return job;
}

async function find(id: string): Promise<string[]> {
  const saveAs = savedAs(id);
  const before = loadFinds('match')[saveAs];
  if (before) return before.ids.map((v) => `yt-${v}`);
  const song = trackStore.get(id) ?? (await catalog.tracksByIds([id]))[0];
  if (!song) return [];

  const name = mainArtist(song.artist);
  const channel = await fetchQuery(`yt-artist:${name.toLowerCase()}`, () => youtube.findArtist(name)).catch(() => null);
  const own = channel
    ? await fetchQuery(`artist-popular:${channel.id}`, () => youtube.artistTracks(channel.id, 'plays')).catch(() => [])
    : [];
  let found = pick(song, own);
  if (found.length === 0) {
    try {
      const results = await youtube.search(`${name} ${plainTitle(song.title)}`);
      found = pick(song, results);
      // Written in other letters: trust YouTube's first answers of about the right length
      if (found.length === 0) found = results.slice(0, 4).filter((v) => Math.abs(v.durationSec - song.durationSec) <= 20);
    } catch (error) {
      if (!(error instanceof DailyLimitError) || !channel) throw error;
      // No searches left: go through everything the artist has uploaded instead
      found = pick(song, await fetchQuery(`artist-uploads:${channel.id}`, () => youtube.uploads(channel.id)));
    }
  }
  const ids = found.slice(0, 3).map((v) => videoIdOf(v.id));
  if (ids.length > 0) saveFind('match', saveAs, ids);
  return ids.map((v) => `yt-${v}`);
}
