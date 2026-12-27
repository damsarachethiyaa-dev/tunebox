import { useEffect, useSyncExternalStore } from 'react';
import { loadFinds, saveFind } from '../storage';
import { catalog } from './catalog';
import { fetchQuery } from '../hooks/useQuery';
import { deezer, deezerPicture, type DeezerSong } from './deezer';
import { likeness, mainArtist, nameKey, plainTitle } from './names';
import type { Track } from './types';

/**
 * Real album covers for YouTube songs. Deezer is quick, so several songs are looked up there at
 * once. What it doesn't have goes to Apple's catalogue, which allows few requests: one at a time,
 * newest on screen first. Which cover it was is remembered for a week.
 */
const GAP_MS = 1300;
/** Apple stops answering for a while when asked too often */
const REST_MS = 14_000;
const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));
const found = new Map<string, Pictures | null>();
const waiting = new Map<string, Track>();
const listeners = new Set<() => void>();
let timer = 0;
let busy = false;

/** Covers arrive one by one, but the cards are redrawn together */
let telling = 0;
const changed = () => {
  telling ||= window.setTimeout(() => {
    telling = 0;
    listeners.forEach((notify) => notify());
  }, 120);
};
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

const EXTRAS =
  /\b(official|music|video|audio|lyrics?|lyrical|visuali[sz]er|song|movie|film|full|hd|4k|8k|live|in concert|teaser|trailer|cover|ft|feat|with|20\d\d)\b/gi;
/** "Awa Awa Medley - Yaka Crew (Live in Concert)" gives ["Awa Awa Medley", "Yaka Crew"] */
const piecesOf = (title: string): string[] =>
  title
    .split(/\s*(?:\||\(|\)|\[|\]|\/|\s[-–—]\s|:|,|\b(?:ft|feat|featuring)\b\.?)\s*/i)
    .map((piece) => piece.replace(EXTRAS, ' ').replace(/[^\p{L}\p{N}\p{M}'’&\s]/gu, ' ').replace(/\s+/g, ' ').trim())
    .filter((piece) => piece.length > 1);

/** What to type into the catalogue for a video, best first */
function searchesFor(video: Track): string[] {
  const artist = nameKey(video.artist);
  const all = piecesOf(video.title).filter((piece) => nameKey(piece) !== artist && nameKey(piece).length > 2);
  // Sinhala and Tamil songs are listed there in English letters
  const latin = all.filter((piece) => /[a-z]/i.test(piece));
  const [first, second] = latin.length > 0 ? latin : all;
  const name = first ?? plainTitle(video.title);
  return [...new Set([`${name} ${mainArtist(video.artist)}`, name.length > 5 ? name : `${name} ${second ?? ''}`.trim()])];
}

function isSameSong(video: Track, song: { title: string; artist: string }): boolean {
  // Labels upload too, so the artist may only be named in the title or the description
  const short = nameKey(`${video.artist} ${video.title}`);
  const long = short + nameKey(video.description.slice(0, 700));
  const title = nameKey(plainTitle(song.title));
  if (title.length < 3) return false;
  const isTitle =
    short.includes(title) ||
    piecesOf(video.title).map(nameKey).some((piece) => piece.length > 4 && Math.abs(piece.length - title.length) <= 3 && likeness(title, piece) >= 0.8);
  const singers = song.artist.split(/\s*(?:,|&|\bfeat(?:uring|\.)?|\bx\b)\s*/i).map(nameKey).filter((name) => name.length > 2);
  return isTitle && singers.some((name) => long.includes(name));
}

/** Saved as "dz" and the picture's code, to tell them from catalogue song IDs */
const DEEZER = 'dz';
const deezerCover = (code: string): Pictures => {
  const url = deezerPicture('cover', code);
  return { coverUrl: url, thumbUrl: url, artUrl: url, wide: false };
};
/** Which song a video is. Labels and fans upload under their own name, so the title and singer are looked up. */
export const identify = (video: Track): Promise<DeezerSong | null> =>
  fetchQuery(`deezer-song:${video.id}`, async () => {
    for (const query of searchesFor(video)) {
      const songs = (await deezer.songs(query)).filter((s) => isSameSong(video, s));
      const song = songs.find((s) => s.cover) ?? songs[0];
      if (song) return song;
    }
    return null;
  });

async function askDeezer(track: Track) {
  try {
    const song = await identify(track);
    if (song?.cover) {
      found.set(track.id, deezerCover(song.cover));
      saveFind('cover', track.id, [DEEZER + song.cover]);
      changed();
      return;
    }
  } catch {
    // Not reachable: Apple's catalogue may be
  }
  line(track);
}

async function run() {
  timer = 0;
  if (busy || waiting.size === 0) return;
  busy = true;
  const saved = loadFinds('cover');
  const known = [...waiting.values()].filter((t) => saved[t.id]);
  let looking: Track | null = null;
  let pause = GAP_MS;
  try {
    if (known.length > 0) {
      // Seen before: all of them in a single request
      const some = known.slice(0, 100);
      const songs = new Map((await catalog.tracksByIds(some.flatMap((t) => saved[t.id].ids))).map((s) => [s.id, s]));
      some.forEach((t) => {
        found.set(t.id, songs.get(saved[t.id].ids[0]) ?? null);
        waiting.delete(t.id);
      });
    } else {
      const track = [...waiting.values()].pop()!;
      looking = track;
      waiting.delete(track.id);
      let song: Track | null = null;
      const [full, short = full] = searchesFor(track);
      for (const [query, shop] of [[full, 'home'], [short, 'home'], [short, 'US']] as const) {
        song = (await catalog.find(query, shop, (t) => isSameSong(track, t))) ?? null;
        if (song) break;
        await wait(GAP_MS / 2);
      }
      looking = null;
      found.set(track.id, song);
      saveFind('cover', track.id, song ? [song.id] : []);
    }
    changed();
  } catch {
    // Asked too often. The song goes back in line, behind the ones asked for since.
    if (looking && !waiting.has(looking.id)) {
      const rest = [...waiting];
      waiting.clear();
      waiting.set(looking.id, looking);
      rest.forEach(([id, track]) => waiting.set(id, track));
    }
    pause = REST_MS;
  } finally {
    busy = false;
    if (waiting.size > 0) timer = window.setTimeout(() => void run(), known.length > 0 && pause === GAP_MS ? 50 : pause);
  }
}

const asking = new Set<string>();
function want(track: Track) {
  if (found.has(track.id)) return;
  const before = loadFinds('cover')[track.id]?.ids;
  if (before?.[0]?.startsWith(DEEZER)) {
    found.set(track.id, deezerCover(before[0].slice(DEEZER.length)));
    changed();
  } else if (before) line(track);
  else if (!asking.has(track.id)) {
    asking.add(track.id);
    void askDeezer(track).finally(() => asking.delete(track.id));
  }
}

function line(track: Track) {
  // Last one in is looked up first, as that is what someone is looking at now
  waiting.delete(track.id);
  waiting.set(track.id, track);
  if (!timer && !busy) timer = window.setTimeout(() => void run(), 250);
}

export interface Pictures {
  coverUrl: string;
  thumbUrl: string;
  artUrl: string;
  wide: boolean;
}

/** A song's pictures, swapped for the album cover once it's found. `seen` holds that back until it is on screen. */
export function usePictures(track: Track, seen = true): Pictures {
  // Only this song's own cover redraws it
  const cover = useSyncExternalStore(subscribe, () => found.get(track.id));
  useEffect(() => {
    if (track.wide && seen) want(track);
  }, [track, seen]);
  return (track.wide && cover) || track;
}
