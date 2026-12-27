import { fetchQuery } from '../hooks/useQuery';
import { audius, onlySongs } from './audius';
import { deezer } from './deezer';
import { artistStore, trackStore } from './entities';
import { genreByName } from './genres';
import { isAudiusId, music } from './music';
import { faceOf } from './photos';
import { guestsIn, LANGUAGE_REGION, mainArtist, nameKey, songKey } from './names';
import { PART_NAMES, partOf } from './moment';
import { buildTaste, lean, loadSignals, mix, rank, shares, topArtists, whyThis, type Signals, type Taste } from './taste';
import type { Artist, Track } from './types';
import { hasYouTube, youtube } from './youtube';

const TOP_ARTISTS = 4;
const GUESTS = 4;
const CHARTS = 3;

/** One part failing shouldn't cost the rest */
const orElse = <T,>(job: Promise<T>, instead: T): Promise<T> => job.catch(() => instead);
const unique = <T,>(items: T[]) => [...new Set(items)];

// Same keys as the pages use, so nothing is fetched twice
const songsBy = (id: string) => orElse(fetchQuery(`artist-popular:${id}`, () => music.artistTracks(id, 'plays')), []);
const chart = (region: string) => orElse(fetchQuery(`yt-trending:${region}`, () => youtube.trending(region)), []);
const byName = (name: string) => orElse(fetchQuery(`yt-artist:${name.toLowerCase()}`, () => youtube.findArtist(name)), null);

/** YouTube has no "similar artists", but the guests on an artist's songs are a good sign of them */
async function guestsOf(songs: Track[], known: Set<string>, limit: number): Promise<Artist[]> {
  if (!hasYouTube) return [];
  const names = new Map<string, { name: string; times: number }>();
  songs.flatMap((t) => guestsIn(t.title)).forEach((name) => {
    const key = nameKey(name);
    if (!known.has(key)) names.set(key, { name, times: (names.get(key)?.times ?? 0) + 1 });
  });
  const likely = [...names.values()].sort((a, b) => b.times - a.times).slice(0, limit);
  return (await Promise.all(likely.map(({ name }) => byName(name)))).filter((a) => a !== null);
}

/** Artists that people play together with these ones */
async function similarTo(names: string[], known: Set<string>, each: number): Promise<{ artist: Artist; of: string }[]> {
  if (!hasYouTube) return [];
  const lists = await Promise.all(
    names.map(async (of) => {
      const similar = (await orElse(deezer.similar(of), [])).filter((name) => !known.has(nameKey(name))).slice(0, each);
      return (await Promise.all(similar.map(byName))).flatMap((artist) => (artist ? [{ artist, of }] : []));
    })
  );
  return lists.flat();
}

async function relatedTo(ids: string[], limit: number): Promise<Artist[]> {
  const some = ids.filter(isAudiusId).slice(0, 2);
  const lists = await Promise.all(some.map((id) => orElse(fetchQuery(`related:${id}`, () => audius.relatedArtists(id)), [])));
  return lists.flat().slice(0, limit);
}

/** Popular songs from the places and genres that fit a taste */
async function popularFor(taste: Taste, region: string): Promise<Track[]> {
  const languages = shares(taste.languages).map(([code]) => LANGUAGE_REGION[code]).filter(Boolean);
  const regions = unique([region, ...languages.slice(0, 2), 'US']).slice(0, CHARTS);
  // Unknown artists are for people who play some
  const wantsIndependent = !hasYouTube || taste.independent > 0.2;
  const genre = wantsIndependent && shares(taste.genres).map(([name]) => genreByName(name)?.name).find(Boolean);
  const lists = await Promise.all([
    ...(hasYouTube ? regions.map(chart) : []),
    genre ? orElse(fetchQuery(`genre-songs:${genre}`, () => audius.trending(genre, 40, 'month')), []) : [],
  ]);
  return onlySongs(lists.flat());
}

/** A playlist made for this person, new every day */
export interface Mix {
  key: string;
  title: string;
  /** The words on its cover */
  label: string;
  big: string;
  about: string;
  imageUrl: string;
  tracks: Track[];
}
const namesIn = (tracks: Track[]) => {
  const names = unique(tracks.map((t) => mainArtist(t.artist))).slice(0, 3);
  return names.length > 1 ? `${names.join(', ')} and more` : (names[0] ?? '');
};
let latestMixes: Mix[] = [];
/** One of the mixes on the home page. Made again if the page was opened directly. */
export async function mixByKey(key: string, signals: Signals, region: string): Promise<Mix | null> {
  if (latestMixes.length === 0) await forYou(signals, region);
  return latestMixes.find((m) => m.key === key) ?? null;
}

export interface ForYou {
  /** "Based on Eminem, Yohani and Hip-Hop/Rap" */
  reason: string;
  songs: Track[];
  because: { name: string; songs: Track[] }[];
  artists: Artist[];
  mixes: Mix[];
  /** Who they play and follow most */
  favorites: Artist[];
  /** One song at a time to suggest, with the reason */
  picks: { track: Track; why: string }[];
  /** What suits this time of day, once there is a habit to go by */
  moment: { title: string; songs: Track[] } | null;
}

/** Null until there is something to go on */
export async function forYou(signals: Signals, region: string): Promise<ForYou | null> {
  await loadSignals(signals);
  const taste = buildTaste(signals);
  const top = topArtists(taste, TOP_ARTISTS);
  if (taste.strength < 1 || top.length === 0) return null;

  const [own, popular] = await Promise.all([Promise.all(top.map((a) => songsBy(a.id))), popularFor(taste, region)]);
  const known = new Set(topArtists(taste, 50).map((a) => nameKey(a.name)));
  const famous = top.filter((a) => !isAudiusId(a.id)).map((a) => a.name);
  const [similar, guests, related] = await Promise.all([
    similarTo(famous.slice(0, 3), known, 2), guestsOf(own.flat(), known, GUESTS), relatedTo(top.map((a) => a.id), 4),
  ]);
  const close = new Map<string, { artist: Artist; of: string }>();
  [...similar, ...[...guests, ...related].map((artist) => ({ artist, of: top[0].name }))].forEach((one) => {
    const key = nameKey(one.artist.name);
    if (!close.has(key) && !taste.hiddenArtists.has(key)) close.set(key, one);
  });
  const nearby = [...close.values()].slice(0, 9).map(({ artist, of }) => {
    taste.near.set(nameKey(artist.name), of);
    return artist;
  });
  const nearbySongs = await Promise.all(nearby.map((a) => songsBy(a.id)));

  const best = (tracks: Track[]) => rank([...new Map(tracks.map((t) => [t.id, t])).values()], taste);
  const enjoyable = mix(best([...own.flat(), ...nearbySongs.flat(), ...popular]), 60, 3);

  const because = top.slice(0, 2).map((artist, i) => {
    const guestNames = new Set(own[i].flatMap((t) => guestsIn(t.title)).map(nameKey));
    const friends = nearbySongs.filter((_, n) => guestNames.has(nameKey(nearby[n].name)) || isAudiusId(nearby[n].id));
    const theirs = mix(best(own[i]), 7, 7);
    const others = mix(best([...friends.flat(), ...popular]).filter((t) => nameKey(t.artist) !== nameKey(artist.name)), 7);
    // One of theirs, then one that goes with it
    return { name: artist.name, songs: Array.from({ length: 7 }, (_, n) => [theirs[n], others[n]]).flat().filter(Boolean) };
  });

  const chartIds = unique(best(popular).filter((t) => t.source === 'youtube').map((t) => t.artistId)).slice(0, 10);
  const fromCharts = await artistStore.load(chartIds);
  const seen = new Set(taste.followed);
  const artists = [...nearby, ...fromCharts].filter((a) => {
    const key = nameKey(a.name);
    if (seen.has(key) || (taste.artists.get(key)?.weight ?? 0) < 0) return false;
    seen.add(key);
    return true;
  });

  // One mix around each favorite: their songs, then what goes with them in style and language
  const favorites = await artistStore.load(topArtists(taste, 12).map((a) => a.id));
  const everything = [...nearbySongs.flat(), ...popular];
  const photos = new Map(await Promise.all([...favorites.slice(0, TOP_ARTISTS), ...nearby.slice(0, 1)].map(async (a) => [a.id, await orElse(faceOf(a), a.imageUrl)] as const)));
  const photoOf = (a?: Artist) => (a && photos.get(a.id)) || a?.imageUrl || '';
  const used = new Set<string>();
  const mixes = top.flatMap((artist, i): Mix[] => {
    // Nearly everything counts as pop, so that alone doesn't make two songs alike
    const style = new Set(own[i].flatMap((t) => t.genres).filter((g) => g !== 'Pop'));
    const languages = new Set(own[i].map((t) => t.language).filter(Boolean));
    // Many songs have no language listed. Those filed under Asian music go with Sinhala, Tamil or Hindi artists, the rest don't.
    // Uploaders often mark those as English too, so English alone proves nothing about them.
    languages.delete('en');
    const isLocal = languages.size > 0 || style.has('Asian');
    const isAlike = (t: Track) =>
      isLocal
        ? languages.has(t.language) || t.genres.includes('Asian')
        : (!t.language || t.language === 'en') && !t.genres.includes('Asian') && (style.size === 0 || t.genres.some((g) => style.has(g)));
    const theirs = mix(best(own[i]), 10, 10);
    const others = mix(
      best(everything).filter((t) => nameKey(t.artist) !== nameKey(artist.name) && isAlike(t) && !used.has(t.id)),
      20,
      2
    );
    const tracks = [...Array.from({ length: 20 }, (_, n) => [n % 2 === 0 ? theirs[n / 2] : undefined, others[n]]).flat()].filter((t): t is Track => !!t);
    if (tracks.length < 8) return [];
    others.forEach((t) => used.add(t.id));
    const photo = photoOf(favorites.find((a) => a.id === artist.id)) || tracks[0].coverUrl;
    return [{ key: String(i + 1), title: `Daily Mix ${i + 1}`, label: 'Daily Mix', big: String(i + 1).padStart(2, '0'), about: namesIn(tracks), imageUrl: photo, tracks }];
  });
  const newToThem = mix(best(everything).filter((t) => !known.has(nameKey(t.artist)) && !taste.heardAt.has(songKey(t))), 30, 2);
  if (newToThem.length >= 8) {
    mixes.push({
      key: 'finds', title: 'Fresh Finds', label: 'Fresh', big: 'Finds', about: 'Songs you haven’t played yet, picked from what you like.',
      imageUrl: photoOf(nearby[0]) || newToThem[0].coverUrl, tracks: newToThem,
    });
  }
  latestMixes = mixes;
  mixes.forEach((m) => trackStore.add(m.tracks));

  // Not what was just played, and a different artist each time
  const rested = best([...everything, ...own.flat()]).filter((t) => Date.now() - (taste.heardAt.get(songKey(t)) ?? 0) > 3 * 86_400_000);
  // Someone new, then a favorite, in turns: they know their favorites already
  const isNew = (t: Track) => !known.has(nameKey(t.artist)) && !taste.followed.has(nameKey(t.artist));
  const [discoveries, usual] = [mix(rested.filter(isNew), 8, 1), mix(rested.filter((t) => !isNew(t)), 4, 1)];
  const picks = Array.from({ length: 8 }, (_, n) => [discoveries[n], n % 2 === 1 ? usual[(n - 1) / 2] : undefined])
    .flat()
    .filter((t): t is Track => !!t)
    .map((track) => ({ track, why: whyThis(track, taste) }));
  const fits = (t: Track) => taste.moment.artists.has(nameKey(t.artist)) || t.genres.some((g) => g !== 'Pop' && taste.moment.genres.has(g));
  const forNow = taste.moment.plays >= 5 ? mix(best([...own.flat(), ...everything]).filter(fits), 20, 3) : [];
  const moment = forNow.length >= 6 ? { title: `For your ${PART_NAMES[partOf()]}`, songs: forNow } : null;

  // Not the same songs in both rows
  const inMoment = new Set(moment?.songs.map((t) => t.id));
  const songs = enjoyable.filter((t) => !inMoment.has(t.id)).slice(0, 30);

  const genre = shares(taste.genres)[0]?.[0];
  const parts = [...top.slice(0, 2).map((a) => a.name), genre].filter(Boolean);
  const reason = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  return { reason: `Based on ${reason}`, songs, because: because.filter((b) => b.songs.length > 3), artists, mixes, favorites, picks, moment };
}

/** The same key wherever it is needed, so it is worked out once */
export function forYouKey(s: Signals, region: string): string {
  const plays = s.history.reduce((n, h) => n + h.full * 31 + h.skips, 0);
  return `for-you:${region}:${s.followedIds.join()}:${s.likedIds.length}:${s.playlistTrackIds.length}:${s.hiddenIds.length}:${s.hiddenArtistIds.length}:${plays}`;
}

/** What to play after a song: like it, but bent towards what this person enjoys */
export async function songsLike(seed: Track, signals: Signals, region: string, limit = 25): Promise<Track[]> {
  await loadSignals(signals);
  const taste = buildTaste(signals);
  lean(taste, seed, Math.max(6, topArtists(taste, 1)[0]?.weight ?? 0));

  const own = seed.artistId ? await songsBy(seed.artistId) : [];
  const [similar, guests, related, popular] = await Promise.all([
    isAudiusId(seed.artistId) ? [] : similarTo([mainArtist(seed.artist)], new Set(), 5),
    guestsOf([seed, ...own], new Set([nameKey(seed.artist)]), 3),
    relatedTo([seed.artistId].filter(Boolean), 3),
    popularFor(taste, region),
  ]);
  const close = [...new Map([...similar.map((s) => s.artist), ...guests, ...related].map((a) => [nameKey(a.name), a])).values()].slice(0, 8);
  close.forEach((a) => taste.near.set(nameKey(a.name), seed.artist));
  const nearby = await Promise.all(close.map((a) => songsBy(a.id)));
  const all = new Map([...own, ...nearby.flat(), ...popular].map((t) => [t.id, t]));
  all.delete(seed.id);
  const songs = mix(rank([...all.values()], taste), limit, 4);
  trackStore.add(songs);
  return songs;
}
