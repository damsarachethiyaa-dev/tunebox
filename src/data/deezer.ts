import { fetchQuery } from '../hooks/useQuery';
import { loadFinds, saveFind } from '../storage';
import { nameKey, withoutOfficial } from './names';

/**
 * Artist photos, covers, release dates and similar artists from Deezer's public catalogue
 * (https://developers.deezer.com/api: no key, 50 requests per 5 seconds, free for non-commercial use).
 *
 * Deezer answers websites only as JSONP, which is a script. It runs in a sandboxed frame of its
 * own, so it can reach neither this page nor anything saved on the device; only text comes back.
 */
const FRAME = `<script>
let n = 0;
onmessage = (e) => {
  const { id, path } = e.data;
  const name = 'answer' + ++n;
  const s = document.createElement('script');
  const done = (reply) => { parent.postMessage({ id, ...reply }, '*'); delete window[name]; s.remove(); };
  window[name] = (data) => done({ text: JSON.stringify(data) });
  s.onerror = () => done({ failed: true });
  s.src = 'https://api.deezer.com/' + path + (path.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + name;
  document.head.append(s);
};
parent.postMessage({ id: 'ready' }, '*');
</script>`;
const PER_SPELL = 40;
const SPELL_MS = 5200;
const PATIENCE_MS = 9000;
const BUSY_CODE = 4;
const KNOWN_FANS = 5000;
/** Below this an artist's picture there is often just an album cover, and their own channel's is better */
const PHOTO_FANS = 1000;

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));
interface Reply {
  id: string;
  text?: string;
  failed?: boolean;
}
const replies = new Map<string, (reply: Reply) => void>();
let opening: Promise<Window> | null = null;

function open(): Promise<Window> {
  opening ??= new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.display = 'none';
    frame.srcdoc = FRAME;
    window.addEventListener('message', (e: MessageEvent<Reply>) => {
      if (e.source === frame.contentWindow && typeof e.data?.id === 'string') replies.get(e.data.id)?.(e.data);
    });
    replies.set('ready', () => resolve(frame.contentWindow!));
    document.body.append(frame);
  });
  return opening;
}

const sent: number[] = [];
async function takeTurn(): Promise<void> {
  for (;;) {
    const now = Date.now();
    while (sent.length > 0 && sent[0] < now - SPELL_MS) sent.shift();
    if (sent.length < PER_SPELL) {
      sent.push(now);
      return;
    }
    await wait(sent[0] + SPELL_MS - now + 20);
  }
}

let asked = 0;
async function ask<T>(path: string): Promise<T> {
  const target = await open();
  for (let attempt = 0; ; attempt++) {
    await takeTurn();
    const id = `q${++asked}`;
    const reply = await new Promise<Reply>((resolve) => {
      replies.set(id, resolve);
      window.setTimeout(() => resolve({ id, failed: true }), PATIENCE_MS);
      target.postMessage({ id, path }, '*');
    });
    replies.delete(id);
    if (reply.failed || !reply.text) throw new Error("Deezer didn't answer");
    const body = JSON.parse(reply.text) as T & { error?: { code?: number } };
    if (!body.error) return body;
    if (body.error.code !== BUSY_CODE || attempt >= 2) throw new Error('Deezer refused');
    await wait(1500 * (attempt + 1));
  }
}

/* ------------------------------------------------------------------- Pictures
   An address is a 32-letter code and any size up to the original's. */
const NO_PICTURE = 'd41d8cd98f00b204e9800998ecf8427e';
const codeIn = (address = ''): string => {
  const code = /\/images\/\w+\/([0-9a-f]{32})\//.exec(address)?.[1] ?? '';
  return code === NO_PICTURE ? '' : code;
};
/** Quality 80, as Deezer gives it: other numbers can't be read back to find a picture's colors */
export const deezerPicture = (kind: 'artist' | 'cover', code: string, size = 500): string =>
  `https://cdn-images.dzcdn.net/images/${kind}/${code}/${size}x${size}-000000-80-0-0.jpg`;

interface RawArtist {
  id: number;
  name: string;
  nb_fan?: number;
  picture_xl?: string;
}
interface RawAlbum {
  id: number;
  title: string;
  cover_xl?: string;
  release_date?: string;
  record_type?: string;
}
interface RawSong {
  title: string;
  duration: number;
  artist?: { name?: string };
  album?: { cover_xl?: string };
}

export interface DeezerArtist {
  id: string;
  /** The code of their photo, or '' */
  photo: string;
}
export interface DeezerRelease {
  id: string;
  title: string;
  cover: string;
  /** "2026-11-13" */
  released: string;
  type: 'album' | 'single';
}
export interface DeezerSong {
  title: string;
  artist: string;
  durationSec: number;
  cover: string;
}

export const deezerArtistKey = (name: string) => `deezer-artist:${nameKey(name)}`;

export const deezer = {
  /** The best-known artist with exactly this name. Remembered for a week. */
  artist: (name: string): Promise<DeezerArtist | null> =>
    fetchQuery(deezerArtistKey(name), async () => {
      const key = nameKey(name);
      const before = loadFinds('photo')[key];
      if (before) return before.ids[0] ? { id: before.ids[0], photo: before.ids[1] ?? '' } : null;
      const named = async (wanted: string, fans: number) => {
        const { data = [] } = await ask<{ data?: RawArtist[] }>(`search/artist?limit=10&q=${encodeURIComponent(wanted)}`);
        return data
          .filter((a) => nameKey(a.name) === nameKey(wanted) && (a.nb_fan ?? 0) >= fans)
          .sort((a, b) => (b.nb_fan ?? 0) - (a.nb_fan ?? 0))[0];
      };
      // "Shreya Ghoshal Official" is Shreya Ghoshal. Only for well-known names: "Flashback Official" may not be Flashback.
      const plain = withoutOfficial(name);
      const best = (await named(name, 0)) ?? (plain !== name ? await named(plain, KNOWN_FANS) : undefined);
      const artist = best ? { id: String(best.id), photo: (best.nb_fan ?? 0) >= PHOTO_FANS ? codeIn(best.picture_xl) : '' } : null;
      saveFind('photo', key, artist ? [artist.id, artist.photo].filter(Boolean) : []);
      return artist;
    }),

  photoOf: async (name: string): Promise<string> => {
    const found = await deezer.artist(name).catch(() => null);
    return found?.photo ? deezerPicture('artist', found.photo) : '';
  },

  /** Newest first, one of each: clean and explicit versions are listed separately */
  releases: async (artistId: string): Promise<DeezerRelease[]> => {
    const { data = [] } = await ask<{ data?: RawAlbum[] }>(`artist/${artistId}/albums?limit=100`);
    const seen = new Set<string>();
    return data
      .filter((raw) => raw.record_type !== 'compile')
      .sort((a, b) => (b.release_date ?? '').localeCompare(a.release_date ?? ''))
      .flatMap((raw): DeezerRelease[] => {
        const key = nameKey(raw.title);
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ id: String(raw.id), title: raw.title, cover: codeIn(raw.cover_xl), released: raw.release_date ?? '', type: raw.record_type === 'album' ? 'album' : 'single' }];
      });
  },

  /** Names of artists people play together with this one */
  similar: (name: string): Promise<string[]> =>
    fetchQuery(`deezer-similar:${nameKey(name)}`, async () => {
      const artist = await deezer.artist(name);
      if (!artist) return [];
      const { data = [] } = await ask<{ data?: RawArtist[] }>(`artist/${artist.id}/related?limit=20`);
      return data.map((a) => a.name);
    }),

  songs: async (query: string): Promise<DeezerSong[]> => {
    const { data = [] } = await ask<{ data?: RawSong[] }>(`search/track?limit=12&q=${encodeURIComponent(query)}`);
    return data.map((raw) => ({ title: raw.title, artist: raw.artist?.name ?? '', durationSec: raw.duration, cover: codeIn(raw.album?.cover_xl) }));
  },
};
