import { fetchQuery } from '../hooks/useQuery';
import { similarTo } from './about';
import { audius } from './audius';
import { catalog, isCatalogId } from './catalog';
import type { Artist, Collection, Track } from './types';
import { EMPTY_COVER } from './types';
import { deezer } from './deezer';
import { isYouTubeId, youtube } from './youtube';
import { nameKey } from './names';

export const isAudiusId = (id: string): boolean => id !== '' && !isYouTubeId(id) && !isCatalogId(id);

/** Asks whichever service an ID belongs to */
async function split<T>(ids: string[], sources: [(id: string) => boolean, (ids: string[]) => Promise<T[]>][]): Promise<T[]> {
  const parts = await Promise.all(
    sources.map(([isTheirs, fetchThem]) => {
      const theirs = ids.filter(isTheirs);
      return theirs.length > 0 ? fetchThem(theirs) : [];
    })
  );
  return parts.flat();
}

/** The catalogue knows artists only by name; their page comes from their YouTube channel */
async function catalogArtist(id: string): Promise<Artist | null> {
  const name = await fetchQuery(`catalog-name:${id}`, () => catalog.artistName(id));
  if (!name) return null;
  const channel = await fetchQuery(`yt-artist:${name.toLowerCase()}`, () => youtube.findArtist(name)).catch(() => null);
  if (channel) return channel;
  const songs = await fetchQuery(`catalog-songs:${id}`, () => catalog.artistSongs(id)).catch((): Track[] => []);
  return {
    id, source: 'youtube', name, handle: '', imageUrl: songs[0]?.coverUrl ?? EMPTY_COVER, bannerUrl: '', followers: 0,
    trackCount: songs.length, verified: false, genres: songs[0]?.genres ?? [], bio: '', location: '', link: songs[0]?.link ?? '',
  };
}

/**
 * Many artists have a second channel, run by VEVO, with fewer subscribers. Their songs stay where
 * they are, but the artist is shown with the bigger number everywhere.
 */
async function withMainChannel(artists: Artist[]): Promise<Artist[]> {
  return Promise.all(
    artists.map(async (artist) => {
      if (!/vevo/i.test(artist.handle)) return artist;
      const main = await fetchQuery(`yt-artist:${artist.name.toLowerCase()}`, () => youtube.findArtist(artist.name)).catch(() => null);
      return main && main.id !== artist.id && nameKey(main.name) === nameKey(artist.name) && main.followers > artist.followers
        ? { ...artist, followers: main.followers, imageUrl: main.imageUrl, bannerUrl: main.bannerUrl || artist.bannerUrl }
        : artist;
    })
  );
}

/** Where an artist is in the catalogue, whichever service their page came from */
export const catalogIdOf = (artist: Artist): Promise<string | null> =>
  isCatalogId(artist.id) ? Promise.resolve(artist.id) : fetchQuery(`catalog-id:${artist.name.toLowerCase()}`, () => catalog.findArtist(artist.name));

export const music = {
  tracksByIds: (ids: string[]): Promise<Track[]> =>
    split(ids, [[isAudiusId, audius.tracksByIds], [isYouTubeId, youtube.tracksByIds], [isCatalogId, catalog.tracksByIds]]),
  artistsByIds: (ids: string[]): Promise<Artist[]> =>
    split(ids, [
      [isAudiusId, audius.artistsByIds],
      [isYouTubeId, (theirs) => youtube.artistsByIds(theirs).then(withMainChannel)],
      [isCatalogId, async (theirs) => (await Promise.all(theirs.map(catalogArtist))).flatMap((a, i) => (a ? [{ ...a, id: theirs[i] }] : []))],
    ]),
  collectionsByIds: (ids: string[]): Promise<Collection[]> =>
    split(ids, [[isAudiusId, audius.collectionsByIds], [isCatalogId, catalog.collectionsByIds]]),
  collectionTracks: (id: string): Promise<Track[]> => (isCatalogId(id) ? catalog.collectionTracks(id) : audius.collectionTracks(id)),
  artist: async (id: string): Promise<Artist | null> => {
    if (isCatalogId(id)) return catalogArtist(id);
    return isYouTubeId(id) ? ((await youtube.artistsByIds([id]).then(withMainChannel))[0] ?? null) : audius.artist(id);
  },
  artistTracks: async (id: string, sort: 'plays' | 'date' = 'plays', limit = 50): Promise<Track[]> => {
    if (isCatalogId(id)) {
      const songs = await fetchQuery(`catalog-songs:${id}`, () => catalog.artistSongs(id));
      return (sort === 'date' ? [...songs].sort((a, b) => b.released.localeCompare(a.released)) : songs).slice(0, limit);
    }
    return isYouTubeId(id) ? youtube.artistTracks(id, sort, limit) : audius.artistTracks(id, sort, limit);
  },
  artistCollections: async (id: string, kind: 'albums' | 'playlists'): Promise<Collection[]> =>
    isAudiusId(id) ? audius.artistCollections(id, kind) : [],
  relatedArtists: async (artist: Artist): Promise<Artist[]> => {
    if (isAudiusId(artist.id)) return audius.relatedArtists(artist.id);
    const [people, listeners] = await Promise.all([deezer.similar(artist.name).catch(() => []), similarTo(artist.name).catch(() => [])]);
    const names = [...new Map([...people, ...listeners].map((name) => [nameKey(name), name])).values()].slice(0, 12);
    const found = await Promise.all(
      names.map((name) => fetchQuery(`yt-artist:${name.toLowerCase()}`, () => youtube.findArtist(name)).catch(() => null))
    );
    return found.filter((a) => a !== null);
  },
};
