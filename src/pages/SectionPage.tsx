import React from 'react';
import { useApp } from '../context/AppContext';
import { audius, onlySongs } from '../data/audius';
import type { Artist, Collection, Track } from '../data/types';
import { regionName, REGIONS } from '../data/regions';
import { catalog } from '../data/catalog';
import { catalogIdOf, isAudiusId, music } from '../data/music';
import { songKey } from '../data/names';
import { hasYouTube, isYouTubeId, youtube } from '../data/youtube';
import { fetchQuery, useQuery } from '../hooks/useQuery';
import { ArtistCard, CollectionCard } from '../components/Cards';
import { CardSkeletons, LoadError, Notice, RowSkeletons } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { TrackList } from '../components/TrackList';
import { MixPage } from './MixPage';

type Section =
  | { kind: 'tracks'; title: string; load: () => Promise<Track[]> }
  | { kind: 'collections'; title: string; load: () => Promise<Collection[]> }
  | { kind: 'artists'; title: string; load: () => Promise<Artist[]> };

const SECTIONS: Record<string, Section> = {
  trending: { kind: 'tracks', title: 'Trending independent songs', load: async () => onlySongs(await audius.trending(undefined, 100)) },
  rising: { kind: 'tracks', title: "Rising artists' songs", load: async () => onlySongs(await audius.rising(80)) },
  playlists: { kind: 'collections', title: 'Popular playlists', load: () => audius.trendingCollections('playlist', 60) },
  albums: { kind: 'collections', title: 'Popular albums', load: () => audius.trendingCollections('album', 60) },
  artists: { kind: 'artists', title: 'Popular artists', load: () => audius.topArtists(undefined, 60) },
};

/** Everything by an artist: the catalogue's songs, then whatever else is on their channel */
async function everySong(artistId: string): Promise<Track[]> {
  if (isAudiusId(artistId)) return audius.artistTracks(artistId, 'plays', 100);
  const artist = await fetchQuery(`artist:${artistId}`, () => music.artist(artistId));
  if (!artist) return [];
  const place = await catalogIdOf(artist).catch(() => null);
  const [songs, uploads] = await Promise.all([
    place ? fetchQuery(`catalog-songs:${place}`, () => catalog.artistSongs(place)).catch(() => []) : [],
    isYouTubeId(artist.id) ? fetchQuery(`artist-uploads:${artist.id}`, () => youtube.uploads(artist.id)).catch(() => []) : [],
  ]);
  if (songs.length + uploads.length === 0) throw new Error('Nothing loaded');
  const have = new Set(songs.map((s) => songKey({ title: s.title, artist: '' })));
  return [...songs, ...uploads.filter((t) => !have.has(songKey({ title: t.title, artist: '' })))];
}

/** "youtube-LK" is YouTube's chart for Sri Lanka */
function findSection(id: string): Section | undefined {
  if (id.startsWith('songs:')) return { kind: 'tracks', title: 'All songs', load: () => everySong(id.slice(6)) };
  const region = id.replace(/^youtube-/, '');
  if (hasYouTube && region !== id && REGIONS.includes(region)) {
    return { kind: 'tracks', title: `Trending in ${regionName(region)}`, load: () => youtube.trending(region) };
  }
  return SECTIONS[id];
}

/** The full list behind a "Show all" */
export const SectionPage: React.FC<{ id: string }> = ({ id }) => {
  const { navigate } = useApp();
  if (id.startsWith('mix:')) return <MixPage mixKey={id.slice(4)} />;
  return <PlainSection id={id} navigate={navigate} />;
};

const PlainSection: React.FC<{ id: string; navigate: ReturnType<typeof useApp>['navigate'] }> = ({ id, navigate }) => {
  const section = findSection(id);
  const query = useQuery<unknown[]>(section ? `section:${id}` : null, () => section!.load());

  if (!section) return <Notice title="We can't find that page" action="Go home" onAction={() => navigate({ page: 'home' })} />;
  const { data } = query;
  return (
    <div className="page">
      <div className="browse-page">
        <h1 className="browse-heading">{section.title}</h1>
        {query.failed ? (
          <LoadError onRetry={query.retry} />
        ) : section.kind === 'tracks' ? (
          data ? <TrackList tracks={data as Track[]} from={`section:${id}`} /> : <RowSkeletons count={12} />
        ) : (
          <div className="media-grid">
            {!data && <CardSkeletons count={12} />}
            {section.kind === 'artists'
              ? (data as Artist[] | undefined)?.map((a) => <ArtistCard key={a.id} artist={a} />)
              : (data as Collection[] | undefined)?.map((c) => <CollectionCard key={c.id} collection={c} />)}
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
};
