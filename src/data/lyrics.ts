import { identify } from './covers';
import { likeness, mainArtist, nameKey, plainTitle } from './names';
import type { Track } from './types';

/**
 * Lyrics from LRCLIB (https://lrclib.net), a free community collection. It holds no licence from
 * publishers, so before TuneBox is offered to the public this needs a licensed service such as
 * Musixmatch. Set VITE_LYRICS=off to hide lyrics everywhere.
 */
export const hasLyrics = import.meta.env.VITE_LYRICS !== 'off';
const API = 'https://lrclib.net/api';

export interface Word {
  text: string;
  /** Seconds into the song */
  at: number;
  end: number;
  /** Sung behind the main voice, written in brackets */
  echo: boolean;
}
export interface LyricLine {
  at: number;
  end: number;
  text: string;
  words: Word[];
}
export interface Lyrics {
  lines: LyricLine[];
  /** False when only the words are known, not when they are sung */
  synced: boolean;
  /** Every word was timed by a person, instead of worked out from its line */
  exact: boolean;
  /** How far the length of this recording is from the one playing, in seconds */
  off: number;
}

export interface LyricsEntry {
  artistName?: string;
  trackName?: string;
  duration?: number;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  hasWordSync?: boolean;
  lyricsfile?: string | null;
}

/* ------------------------------------------------------------------ Reading the formats */
/** One value from the simple YAML these files use */
function unquote(value: string): string {
  if (value.startsWith("'")) return value.slice(1, value.endsWith("'") && value.length > 1 ? -1 : undefined).replace(/''/g, "'");
  if (value.startsWith('"')) {
    try {
      return JSON.parse(value) as string;
    } catch {
      return value.replace(/^"|"$/g, '');
    }
  }
  return value;
}

interface Timed {
  text: string;
  at: number;
  end: number;
  words: { text: string; at: number; end: number }[];
}

/** Lines with a time for every word: "- text", "start_ms", "end_ms" and an indented list of words */
function readWordFile(file: string): Timed[] {
  const lines: Timed[] = [];
  let inLines = false;
  let target: { text: string; at: number; end: number } | null = null;
  for (const row of file.split('\n')) {
    if (/^\S/.test(row) && !row.startsWith('- ')) {
      inLines = row.startsWith('lines:');
      continue;
    }
    if (!inLines) continue;
    const [, indent, key, value] = /^(\s*(?:- )?)([a-z_]+):\s?(.*)$/.exec(row) ?? [];
    if (key === undefined) continue;
    if (key === 'text') {
      const item = { text: unquote(value), at: 0, end: 0 };
      if (indent === '- ') {
        const line = { ...item, words: [] };
        lines.push(line);
        target = line;
      } else {
        lines[lines.length - 1]?.words.push(item);
        target = item;
      }
    } else if (target && key === 'start_ms') target.at = Number(value) / 1000;
    else if (target && key === 'end_ms') target.end = Number(value) / 1000;
  }
  return lines;
}

function readLineTimes(lrc: string): Timed[] {
  return lrc.split('\n').flatMap((row) => {
    const [, m, s, words] = /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(row) ?? [];
    return m === undefined ? [] : [{ text: words.replace(/<[\d:.]+>/g, '').trim(), at: Number(m) * 60 + Number(s), end: 0, words: [] }];
  });
}

/* ------------------------------------------------------------------ Timing every word */
const VOWELS = /[aeiouyàâäéèêëïîôöùûüáíóúãõæœøåœ]+/gi;
/** Roughly how long a word takes to sing */
function weight(word: string): number {
  const letters = word.replace(/[^\p{L}\p{N}]/gu, '');
  const syllables = /^[\p{Script=Latin}\p{N}]*$/u.test(letters) ? (letters.match(VOWELS)?.length ?? 1) : (letters.match(/\p{Lo}/gu)?.length ?? 1) * 0.7;
  return Math.max(1, syllables) + letters.length * 0.06 + (/[,.;!?…]$/.test(word) ? 0.5 : 0);
}

/** Longest a syllable is assumed to last, so a pause before the next line isn't sung through */
const SLOWEST = 0.46;

function finish(raw: Timed[]): LyricLine[] {
  return raw.map((line, i) => {
    const next = raw[i + 1]?.at ?? line.at + 6;
    let bracket = 0;
    const echo = (text: string) => {
      const inside = bracket > 0 || text.trimStart().startsWith('(');
      bracket = Math.max(0, bracket + (text.match(/\(/g)?.length ?? 0) - (text.match(/\)/g)?.length ?? 0));
      return inside;
    };
    if (line.words.length > 0) {
      // Pieces of one word ("sum", "mer ") come separately; join them unless a space follows
      const words: Word[] = [];
      let open = false;
      line.words.forEach((w, n) => {
        const end = Math.max(w.at + 0.06, w.end || Math.min(line.words[n + 1]?.at ?? (line.end || next), w.at + 2.5));
        const last = words[words.length - 1];
        if (open && last) {
          last.text += w.text.trimEnd();
          last.end = end;
        } else if (w.text.trim()) words.push({ text: w.text.trim(), at: w.at, end, echo: false });
        open = w.text.trim() !== '' && !/\s$/.test(w.text) && n < line.words.length - 1 && !/^\s/.test(line.words[n + 1].text);
      });
      words.forEach((w) => (w.echo = echo(w.text)));
      return { at: words[0]?.at ?? line.at, end: words[words.length - 1]?.end ?? next, text: line.text, words };
    }
    const parts = line.text.split(/\s+/).filter(Boolean);
    const weights = parts.map(weight);
    const total = weights.reduce((a, b) => a + b, 0);
    const length = Math.min(Math.max(0.3, (next - line.at) * 0.94), total * SLOWEST);
    let at = line.at;
    const words = parts.map((text, n) => {
      const start = at;
      at += (weights[n] / total) * length;
      return { text, at: start, end: at, echo: echo(text) };
    });
    return { at: line.at, end: words.length > 0 ? at : next, text: line.text, words };
  });
}

/* ------------------------------------------------------------------ Made for reading */
/** People read subtitles comfortably when they stay up about this long, two or three rows at most */
const STAY_SEC = 3.2;

export interface LyricBlock extends LyricLine {
  /** Positions in `words` where a new row starts */
  rows: number[];
}

/** Joins quick lines, as in rap, so the text on screen changes less often and there is time to read it */
export function toBlocks(lines: LyricLine[], mostRows = 3, mostLetters = 96): LyricBlock[] {
  const blocks: LyricBlock[] = [];
  lines.forEach((line, i) => {
    if (line.words.length === 0) return;
    const last = blocks[blocks.length - 1];
    const next = lines[i + 1]?.at ?? line.end;
    const isShort = last && line.at - last.at < STAY_SEC && next - last.at < STAY_SEC * 2.2;
    const isTogether = last && line.at - last.end < 1.2;
    if (last && isShort && isTogether && last.rows.length < mostRows && last.text.length + line.text.length < mostLetters) {
      last.rows.push(last.words.length);
      last.words = [...last.words, ...line.words];
      last.text += ` ${line.text}`;
      last.end = line.end;
    } else blocks.push({ ...line, rows: [0] });
  });
  return blocks;
}

/* ------------------------------------------------------------------ Finding the right one */
const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));
const GAP_MS = 350;
const RETRIES = 4;
/** LRCLIB turns away anyone who asks quickly, so questions go one after another, and again after a pause */
let line: Promise<unknown> = Promise.resolve();
function ask(params: Record<string, string>): Promise<LyricsEntry[]> {
  const job = line.then(() => askNow(params));
  line = job.catch(() => undefined).then(() => wait(GAP_MS));
  return job;
}
async function askNow(params: Record<string, string>): Promise<LyricsEntry[]> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}/search?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(12000) });
    if (res.ok) {
      const found: unknown = await res.json();
      return Array.isArray(found) ? (found as LyricsEntry[]) : [];
    }
    if (res.status === 404) return [];
    if (attempt >= RETRIES || (res.status !== 429 && res.status < 500)) throw new Error(`Lyrics answered ${res.status}`);
    await wait(1200 * 2 ** attempt);
  }
}

/** Different recordings only, and few of them: some songs are listed twenty times, with every word's time */
const MOST_ENTRIES = 8;
function trim(entries: LyricsEntry[]): LyricsEntry[] {
  const best = new Map<string, LyricsEntry>();
  const value = (e: LyricsEntry) => (e.hasWordSync ? 2 : 0) + (e.syncedLyrics ? 1 : 0);
  entries.forEach((e) => {
    const key = String(Math.round((e.duration ?? 0) / 2));
    const had = best.get(key);
    if (!had || value(e) > value(had)) best.set(key, e);
  });
  return [...best.values()]
    .sort((a, b) => value(b) - value(a))
    .slice(0, MOST_ENTRIES)
    .map(({ artistName, trackName, duration, plainLyrics, syncedLyrics, hasWordSync, lyricsfile }) => ({
      artistName, trackName, duration, plainLyrics: syncedLyrics ? null : plainLyrics, syncedLyrics, hasWordSync, lyricsfile: hasWordSync ? lyricsfile : null,
    }));
}

/** Everything written down for a song: album version, video version, live and so on */
export async function lyricsEntries(track: Track): Promise<LyricsEntry[]> {
  const named = track.source === 'youtube' && track.wide ? await identify(track).catch(() => null) : null;
  const names = [...(named ? [named] : []), { artist: track.artist, title: track.title }].map((s) => ({ artist: mainArtist(s.artist), title: plainTitle(s.title) }));
  for (const { artist, title } of names.filter((n, i) => names.findIndex((m) => nameKey(m.artist + m.title) === nameKey(n.artist + n.title)) === i)) {
    const isTitle = (e: LyricsEntry) => {
      const [a, b] = [nameKey(plainTitle(e.trackName ?? '')), nameKey(title)];
      // A short name is part of many others, so it has to be the whole of it
      return a !== '' && (a === b || (Math.min(a.length, b.length) > 5 && (a.includes(b) || b.includes(a))));
    };
    const isArtist = (e: LyricsEntry) => {
      const [a, b] = [nameKey(e.artistName ?? ''), nameKey(artist)];
      return a !== '' && b !== '' && (a.includes(b) || b.includes(a) || likeness(b, a) >= 0.75);
    };
    const own = (await ask({ artist_name: artist, track_name: title })).filter((e) => isTitle(e) && isArtist(e));
    if (own.length > 0) return trim(own);
    const wider = (await ask({ q: `${artist} ${title}` })).filter((e) => isTitle(e) && isArtist(e));
    if (wider.length > 0) return trim(wider);
  }
  return [];
}

/**
 * The version whose length fits what is really playing, since a music video often starts later than
 * the album version. Among those that fit, one with a time for each word wins.
 */
export function bestLyrics(entries: LyricsEntry[], durationSec: number): Lyrics | null {
  const off = (e: LyricsEntry) => Math.abs((e.duration ?? 0) - durationSec);
  const cost = (e: LyricsEntry) => {
    const far = off(e);
    // Within two seconds they are the same recording
    return (far <= 2 ? far * 0.2 : 3 + far) - (e.hasWordSync ? 2 : 0) + (e.syncedLyrics ? 0 : 1000);
  };
  const [best] = [...entries].sort((a, b) => cost(a) - cost(b));
  if (!best) return null;
  const timed = best.hasWordSync && best.lyricsfile ? readWordFile(best.lyricsfile) : [];
  const exact = timed.some((l) => l.words.length > 0);
  const lines = exact ? timed : readLineTimes(best.syncedLyrics ?? '');
  if (lines.some((l) => l.text)) return { lines: finish(lines.sort((a, b) => a.at - b.at)), synced: true, exact, off: off(best) };
  const plain = (best.plainLyrics ?? '').split('\n').map((text) => ({ at: 0, end: 0, text: text.trim(), words: [] }));
  return plain.some((l) => l.text) ? { lines: plain, synced: false, exact: false, off: 0 } : null;
}
