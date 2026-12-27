import { deezer, deezerPicture } from './deezer';
import { loadFace, saveFace } from '../storage';
import { nameKey } from './names';
import { fit } from './pictures';
import { SHARP, sharpnessOf } from './sharpness';
import type { Artist } from './types';

/**
 * Large, free photos of artists from Wikimedia Commons. Only photos people have tagged as showing
 * that artist are used, and each comes with the credit its licence asks for.
 */
export interface Photo {
  src: string;
  /** Real pixels in `src`, so it is never shown bigger than it is */
  width: number;
  height: number;
  credit: string;
  link: string;
  /** How well it suits the top of a page */
  points?: number;
}
export interface ArtistPhotos {
  /** Big enough to fill the top of a page */
  wide: Photo | null;
  /** Sharp, but square or taller than it is wide */
  portrait: Photo | null;
}

interface FileInfo {
  width: number;
  height: number;
  /** Bytes of the original */
  size: number;
  mime: string;
  url: string;
  descriptionurl: string;
  thumburl?: string;
  thumbwidth?: number;
  thumbheight?: number;
  extmetadata?: Record<string, { value?: string }>;
}
interface FilePage {
  title: string;
  index?: number;
  imageinfo?: FileInfo[];
  categories?: { title: string }[];
}

async function ask<T>(host: string, params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams({ format: 'json', origin: '*', ...params });
  const res = await fetch(`https://${host}/w/api.php?${query}`, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`${host} answered ${res.status}`);
  return (await res.json()) as T;
}
/** `width` is how many pixels to ask for; smaller originals come as they are */
const INFO = (width: number) => ({
  prop: 'imageinfo', iiprop: 'size|mime|url|extmetadata', iiextmetadatafilter: 'LicenseShortName|Artist', iiurlwidth: String(width),
});
const plain = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function toPhoto(info: FileInfo): Photo {
  const by = plain(info.extmetadata?.Artist?.value ?? '').slice(0, 60);
  const licence = info.extmetadata?.LicenseShortName?.value ?? '';
  const isSmaller = info.thumburl && (info.thumbwidth ?? 0) < info.width;
  return {
    src: isSmaller ? info.thumburl! : info.url,
    width: isSmaller ? info.thumbwidth! : info.width,
    height: isSmaller ? info.thumbheight! : info.height,
    credit: [by, licence].filter(Boolean).join(', '),
    link: info.descriptionurl,
  };
}

interface Claims {
  claims?: Record<string, { mainsnak?: { datavalue?: { value: unknown } } }[]>;
}
const claim = (e: Claims | undefined, property: string) => {
  const value = e?.claims?.[property]?.[0]?.mainsnak?.datavalue?.value;
  return typeof value === 'string' ? value : '';
};

/** Alone and on stage is what a header wants; crowds, objects and group photos aren't */
function score(page: FilePage, name: string, info: FileInfo): number {
  const { title } = page;
  if (page.categories?.some((c) => /paint|drawing|illustration|mural|sculpture|statue|wax|graffiti|cosplay|impersonat|fan art/i.test(c.title))) return -1;
  const words = title.replace(/^File:|\.\w+$/g, '');
  if (!nameKey(words).includes(nameKey(name))) return -1;
  if (/logo|mural|poster|cover|wax|statue|sign|star\b|outfit|stage for|crowd|audience|fans|bus\b|remote|chart|signature|graffiti|meeting|building|house|casa/i.test(words)) return -1;
  let points = 10;
  if (/\b(and|with|y|e|et|feat)\b|&/i.test(words.replace(name, ''))) points -= 6;
  // "Someone, Name and others" is a group; "Name in Washington, D.C." is not
  if (!nameKey(words).startsWith(nameKey(name))) points -= 3;
  if (/concert|live|perform|festival|tour|stage|\b(lollapalooza|coachella|glastonbury|wireless)\b/i.test(words)) points += 2;
  // Mostly taken from far away, with the artist tiny on a big stage
  if (/\b(set|stage|arena|stadium|place|cent(er|re)|opening|dancers|band)\b/i.test(words)) points -= 2.5;
  // Newer photos and better cameras
  const year = Number(/\b(20[0-2]\d)\b/.exec(words)?.[1] ?? 2008);
  // A blurry photo has little detail to store, so it takes far fewer bytes for each pixel
  const detail = info.size / (info.width * info.height);
  return points + (year - 2005) * 0.15 + Math.min(1.5, info.width / 3000) + Math.min(2.4, detail * 5);
}

/** With a sharp portrait at hand, a stage photo has to be a good one to be used instead */
const GOOD_STAGE = 15;

/** For the top of a page: a wide stage photo if there is a good, sharp one, and the best portrait */
export async function artistPhotos(artist: Artist): Promise<ArtistPhotos> {
  const [official, free] = await Promise.all([
    deezer.artist(artist.name).catch(() => null),
    freePhotos(artist.name).catch((): { wide: Photo[]; portrait: Photo | null } => ({ wide: [], portrait: null })),
  ]);
  const portraits: Photo[] = [
    ...(official?.photo
      ? [{ src: deezerPicture('artist', official.photo, 1200), width: 1200, height: 1200, credit: 'Deezer', link: `https://www.deezer.com/artist/${official.id}` }]
      : []),
    ...(free.portrait ? [free.portrait] : []),
    ...(/ggpht|googleusercontent/.test(artist.imageUrl) ? [{ src: fit(artist.imageUrl, 400), width: 800, height: 800, credit: 'YouTube', link: artist.link }] : []),
  ];
  const portrait = await sharpest(portraits, (p) => p.src.replace('/1200x1200-', '/500x500-'));
  const stage = free.wide.filter((p) => !portrait || (p.points ?? 0) >= GOOD_STAGE);
  for (const photo of stage.slice(0, 3)) {
    const sharp = await sharpnessOf(photo.src);
    if (sharp < 0 || sharp >= SHARP) return { wide: photo, portrait };
  }
  return { wide: null, portrait };
}

/** The first that is sharp enough, or else the sharpest there is */
async function sharpest<T>(pictures: T[], address: (picture: T) => string): Promise<T | null> {
  let best: T | null = null;
  let most = -2;
  for (const picture of pictures) {
    const sharp = await sharpnessOf(address(picture));
    if (sharp >= SHARP) return picture;
    if (sharp > most) [best, most] = [picture, sharp];
  }
  return best;
}

/**
 * One photo of an artist, for cards and lists: their official one, their channel's picture, or a
 * free one, whichever is sharp. Artists on Audius keep their own, as they may have a famous namesake.
 */
export async function faceOf(artist: Artist): Promise<string> {
  if (artist.source !== 'youtube') return artist.imageUrl;
  const before = loadFace(artist.id);
  if (before) return before;
  const official = await deezer.photoOf(artist.name);
  const isSharp = async (url: string) => (await sharpnessOf(fit(url, 200))) >= SHARP;
  let face = official && (await isSharp(official)) ? official : '';
  if (!face && !official && (await isSharp(artist.imageUrl))) face = artist.imageUrl;
  if (!face) {
    // A famous artist whose official photo is blurry: a real photo says more than their channel's logo
    const free = await freePhotos(artist.name).catch(() => null);
    const choices = [free?.portrait?.src, artist.imageUrl, official].filter((url): url is string => !!url);
    face = (await sharpest(choices, (url) => fit(url, 200))) ?? artist.imageUrl;
  }
  saveFace(artist.id, face);
  return face;
}

/** The best few wide photos on Commons, and the one Wikipedia uses */
async function freePhotos(name: string): Promise<{ wide: Photo[]; portrait: Photo | null }> {
  const none = { wide: [], portrait: null };
  const { search = [] } = await ask<{ search?: { id: string; label?: string }[] }>('www.wikidata.org', {
    action: 'wbsearchentities', search: name, language: 'en', type: 'item', limit: '10',
  });
  const ids = search.filter((f) => nameKey(f.label ?? '') === nameKey(name)).map((f) => f.id);
  if (ids.length === 0) return none;
  const { entities = {} } = await ask<{ entities?: Record<string, Claims> }>('www.wikidata.org', { action: 'wbgetentities', ids: ids.join('|'), props: 'claims' });
  // The one with a MusicBrainz number is the musician, not a town or a duck
  const id = ids.find((one) => claim(entities[one], 'P434'));
  if (!id) return none;

  const screen = Math.min(3840, Math.round(window.innerWidth * (window.devicePixelRatio || 1)));
  const main = claim(entities[id], 'P18');
  const [tagged, own] = await Promise.all([
    ask<{ query?: { pages?: Record<string, FilePage> } }>('commons.wikimedia.org', {
      action: 'query', generator: 'search', gsrnamespace: '6', gsrlimit: '50',
      gsrsearch: `haswbstatement:P180=${id} filetype:bitmap filew:>1800`, ...INFO(screen > 1920 ? 2560 : 1920),
      prop: 'imageinfo|categories', cllimit: '500', clshow: '!hidden',
    }),
    main
      ? ask<{ query?: { pages?: Record<string, FilePage> } }>('commons.wikimedia.org', { action: 'query', titles: `File:${main}`, ...INFO(1280) })
      : Promise.resolve(null),
  ]);
  const wide = Object.values(tagged.query?.pages ?? {})
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      if (!info || !/jpe?g|png|webp/.test(info.mime)) return [];
      const shape = info.width / info.height;
      const points = shape >= 1.25 && shape <= 2.4 ? score(page, name, info) : -1;
      return points > 5 ? [{ info, points }] : [];
    })
    .sort((a, b) => b.points - a.points)
    .slice(0, 3);
  const portrait = Object.values(own?.query?.pages ?? {})[0]?.imageinfo?.[0];
  return { wide: wide.map(({ info, points }) => ({ ...toPhoto(info), points })), portrait: portrait && portrait.width >= 700 ? toPhoto(portrait) : null };
}
