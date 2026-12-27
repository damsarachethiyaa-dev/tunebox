import { mainArtist, nameKey, plainTitle } from './names';
import type { Track } from './types';

/* ------------------------------------------------------- Biographies: Wikipedia */
export interface Biography {
  text: string;
  link: string;
}
const MUSICAL = /\b(singer|rapper|musician|band|duo|group|dj|disc jockey|producer|songwriter|composer|vocalist|artist|orchestra|guitarist|pianist)\b/i;

interface Page {
  title: string;
  extract?: string;
  description?: string;
  fullurl?: string;
}
async function pages(which: Record<string, string>): Promise<Page[]> {
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*', ...which,
    prop: 'extracts|description|info',
    exintro: '1', explaintext: '1', exlimit: 'max', inprop: 'url',
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
  const body = (await res.json()) as { query?: { pages?: Record<string, Page> } };
  return Object.values(body.query?.pages ?? {});
}

export async function biography(name: string): Promise<Biography | null> {
  // "Dido (singer)" is Dido, "Dido's Lament" isn't
  const isThem = (p: Page) =>
    nameKey(p.title.replace(/\s*\(.*\)$/, '')) === nameKey(name) && !!p.extract && MUSICAL.test(`${p.description ?? ''} ${p.extract.slice(0, 200)}`);
  const titles = [name, ...['musician', 'singer', 'rapper', 'band', 'DJ', 'group'].map((what) => `${name} (${what})`)].join('|');
  const page =
    (await pages({ titles, redirects: '1' })).find(isThem) ??
    (await pages({ generator: 'search', gsrsearch: `${name} musician`, gsrlimit: '6' })).find(isThem);
  if (!page?.extract) return null;
  return { text: page.extract, link: page.fullurl ?? '' };
}

/* ---------------------------------- Credits: Wikidata. Similar artists: ListenBrainz */
async function wikidata<T>(params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ format: 'json', origin: '*', ...params });
  const res = await fetch(`https://www.wikidata.org/w/api.php?${query}`, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
  return (await res.json()) as T;
}
interface Found {
  id: string;
  label?: string;
  description?: string;
}
interface Entity {
  labels?: { en?: { value: string }; mul?: { value: string } };
  claims?: Record<string, { mainsnak?: { datavalue?: { value: string | { id?: string } } } }[]>;
}
const find = async (search: string): Promise<Found[]> =>
  (await wikidata<{ search?: Found[] }>({ action: 'wbsearchentities', search, language: 'en', type: 'item', limit: '15' })).search ?? [];
const details = async (ids: string[], props: string): Promise<Record<string, Entity>> =>
  ids.length === 0
    ? {}
    : ((await wikidata<{ entities?: Record<string, Entity> }>({ action: 'wbgetentities', ids: ids.slice(0, 50).join('|'), props, languages: 'en|mul' })).entities ?? {});

export interface Credit {
  name: string;
  roles: string[];
}
const ROLES: [string, string][] = [
  ['P86', 'Writer'],
  ['P676', 'Writer'],
  ['P162', 'Producer'],
];

/** Who wrote and produced a song. Mostly well-known songs are listed. */
export async function creditsFor(track: Track): Promise<Credit[]> {
  const artist = nameKey(mainArtist(track.artist));
  const title = plainTitle(track.title);
  const song = (await find(title)).find(
    (f) => nameKey(plainTitle(f.label ?? '')) === nameKey(title) && /song|single|track|composition/i.test(f.description ?? '') && nameKey(f.description ?? '').includes(artist)
  );
  if (!song) return [];
  const claims = (await details([song.id], 'claims'))[song.id]?.claims ?? {};
  const people = new Map<string, Set<string>>();
  for (const [property, role] of ROLES) {
    for (const claim of claims[property] ?? []) {
      const value = claim.mainsnak?.datavalue?.value;
      const id = typeof value === 'object' ? value.id : undefined;
      if (id) people.set(id, (people.get(id) ?? new Set()).add(role));
    }
  }
  const names = await details([...people.keys()], 'labels');
  return [...people].flatMap(([id, roles]) => {
    const name = names[id]?.labels?.en?.value ?? names[id]?.labels?.mul?.value;
    return name ? [{ name, roles: [...roles] }] : [];
  });
}

const SIMILAR = 'https://labs.api.listenbrainz.org/similar-artists/json';
const METHOD = 'session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30';
/** The artist's MusicBrainz ID, as Wikidata has it */
const MBID = 'P434';

/** Names of artists the same people listen to */
export async function similarTo(name: string): Promise<string[]> {
  const people = (await find(name)).filter((f) => nameKey(f.label ?? '') === nameKey(name)).slice(0, 8);
  const all = await details(people.map((f) => f.id), 'claims');
  const id = people.map((f) => all[f.id]?.claims?.[MBID]?.[0]?.mainsnak?.datavalue?.value).find((v) => typeof v === 'string');
  if (!id) return [];
  const res = await fetch(`${SIMILAR}?artist_mbids=${id as string}&algorithm=${METHOD}`, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`ListenBrainz answered ${res.status}`);
  const list = (await res.json()) as { name?: string }[];
  return Array.isArray(list) ? list.map((a) => a.name ?? '').filter((n) => n && nameKey(n) !== nameKey(name)) : [];
}
