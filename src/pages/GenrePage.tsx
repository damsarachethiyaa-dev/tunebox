import React from 'react';
import { audius, onlySongs } from '../data/audius';
import { genreBySlug, SPOKEN, type Genre } from '../data/genres';
import { useQuery } from '../hooks/useQuery';
import { ArtistCard, CollectionCard } from '../components/Cards';
import { LoadError, Notice, RowSkeletons } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { ActionBar } from '../components/Hero';
import { Shelf } from '../components/Shelf';
import { TrackList } from '../components/TrackList';
import { useApp } from '../context/AppContext';
import { EMPTY_COVER } from '../data/types';
import { Pic } from '../components/Pic';

const genreSongs = (genre: Genre) => async () => {
  const tracks = await audius.trending(genre.name, 40, 'month');
  return SPOKEN.has(genre.name) ? tracks : onlySongs(tracks);
};

export const GenreShelves: React.FC<{ genre: Genre }> = ({ genre }) => {
  const { isPlayingFrom, togglePlayFrom } = useApp();
  const songs = useQuery(`genre-songs:${genre.name}`, genreSongs(genre));
  const artists = useQuery(`genre-artists:${genre.name}`, () => audius.topArtists(genre.name, 20));
  const lists = useQuery(`genre-lists:${genre.name}`, async () => {
    const found = await audius.search(genre.name.split('/')[0], 20);
    return [...found.playlists, ...found.albums].filter((c) => c.trackCount > 2).sort((a, b) => b.likes - a.likes);
  });
  const from = `genre:${genre.slug}`;

  if (songs.failed) return <LoadError onRetry={songs.retry} />;
  return (
    <>
      {songs.data ? (
        <section style={{ marginBottom: 36 }}>
          <ActionBar
            label={genre.name}
            playing={isPlayingFrom(from)}
            disabled={songs.data.length === 0}
            onPlay={() => togglePlayFrom(from, songs.data ?? [])}
          />
          <TrackList tracks={songs.data.slice(0, 20)} from={from} />
          {songs.data.length === 0 && <Notice title={`No ${genre.name} right now`} />}
        </section>
      ) : (
        <RowSkeletons />
      )}
      <Shelf title={`Popular in ${genre.name}`} query={artists} render={(a) => <ArtistCard key={a.id} artist={a} />} />
      <Shelf title={`${genre.name} playlists and albums`} query={lists} render={(c) => <CollectionCard key={c.id} collection={c} />} />
    </>
  );
};

export const GenrePage: React.FC<{ id: string }> = ({ id }) => {
  const { navigate } = useApp();
  const genre = genreBySlug(id);
  if (!genre) {
    return (
      <Notice title="We can't find that genre" action="Browse genres" onAction={() => navigate({ page: 'search' })} />
    );
  }
  return (
    <div className="page">
      <section
        className="genre-hero"
        style={{ background: `linear-gradient(180deg, ${genre.color} 0%, rgba(18, 18, 18, 0.92) 100%)` }}
      >
        <h1 className="entity-h1">{genre.name}</h1>
        <GenreCovers genre={genre} />
      </section>
      <div className="entity-body">
        <GenreShelves genre={genre} />
      </div>
      <Footer />
    </div>
  );
};

/** The covers of its biggest songs, fanned out at the side */
const GenreCovers: React.FC<{ genre: Genre }> = ({ genre }) => {
  const songs = useQuery(`genre-songs:${genre.name}`, genreSongs(genre)).data ?? [];
  const covers = songs.filter((t) => t.coverUrl !== EMPTY_COVER).slice(0, 3);
  return (
    <div className="genre-covers" aria-hidden="true">
      {covers.map((t) => (
        <Pic key={t.id} src={t.coverUrl} width={200} />
      ))}
    </div>
  );
};
