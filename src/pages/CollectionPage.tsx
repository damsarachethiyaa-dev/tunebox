import React, { useState } from 'react';
import { HeartFilledIcon } from '../components/Icons';
import { MoreLikeThese, PlaylistCover } from '../components/PlaylistCover';
import { useApp } from '../context/AppContext';
import { isCatalogId } from '../data/catalog';
import { music } from '../data/music';
import { trackStore } from '../data/entities';
import { formatCount, formatDate, songCount, type OwnPlaylist } from '../data/types';
import { pressable } from '../hooks/pressable';
import { useQuery } from '../hooks/useQuery';
import { HeroSkeleton, LoadError, Notice, RowSkeletons } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { ActionBar, Hero, LongText } from '../components/Hero';
import { CheckCircleFilledIcon, OpenLinkIcon, PlusCircleOutlineIcon } from '../components/Icons';
import { TrackList } from '../components/TrackList';

/** A playlist or album on Audius */
export const CollectionPage: React.FC<{ id: string }> = ({ id }) => {
  const { navigate, isPlayingFrom, togglePlayFrom, inLibrary, toggleSaveCollection, openContextMenu } = useApp();
  const query = useQuery(`collection:${id}`, async () => (await music.collectionsByIds([id]))[0] ?? null);
  const songs = useQuery(`collection-tracks:${id}`, () => music.collectionTracks(id));
  const collection = query.data;

  if (query.failed) return <LoadError onRetry={query.retry} />;
  if (collection === null) {
    return (
      <Notice title="We can't find that page" action="Go home" onAction={() => navigate({ page: 'home' })}>
        It may have been deleted or made private.
      </Notice>
    );
  }
  if (!collection) {
    return (
      <div className="page">
        <HeroSkeleton />
        <div className="entity-body">
          <RowSkeletons />
        </div>
      </div>
    );
  }

  const isAlbum = collection.kind === 'album';
  const from = `${collection.kind}:${id}`;
  const saved = inLibrary(collection.kind, id);
  const where = isCatalogId(id) ? 'Apple Music' : 'Audius';
  const released = formatDate(collection.released);

  return (
    <div className="page">
      <Hero type={isAlbum ? 'Album' : 'Playlist'} title={collection.title} imageUrl={collection.coverUrl}>
        <div className="detail-stats-row">
          <span
            className="detail-creator-strong"
            {...pressable(() => navigate({ page: 'artist', id: collection.creatorId || songs.data?.[0]?.artistId || '' }))}
          >
            {collection.creator}
          </span>
          {released && <span>{released}</span>}
          {songs.data && <span>{songCount(songs.data)}</span>}
          {collection.likes > 0 && <span>{formatCount(collection.likes)} likes</span>}
        </div>
      </Hero>
      <div className="entity-body">
        <ActionBar
          label={collection.title}
          playing={isPlayingFrom(from)}
          onPlay={() => togglePlayFrom(from, songs.data ?? (() => music.collectionTracks(id)))}
          onMenu={(e) => openContextMenu(e, { kind: 'collection', collection })}
        >
          <button
            className="action-icon-btn"
            aria-label={saved ? 'Remove from Your Library' : 'Save to Your Library'}
            title={saved ? 'Remove from Your Library' : 'Save to Your Library'}
            onClick={() => toggleSaveCollection(collection)}
          >
            {saved ? <CheckCircleFilledIcon size={28} /> : <PlusCircleOutlineIcon size={28} />}
          </button>
          <a className="action-icon-btn" href={collection.link} target="_blank" rel="noreferrer" title={`Open on ${where}`} aria-label={`Open on ${where}`}>
            <OpenLinkIcon size={24} />
          </a>
        </ActionBar>
        <LongText text={collection.description} />
        {songs.failed ? (
          <LoadError onRetry={songs.retry} />
        ) : !songs.data ? (
          <RowSkeletons />
        ) : songs.data.length === 0 ? (
          <Notice title="No songs to play here">They may have been removed by the artist.</Notice>
        ) : (
          <TrackList tracks={songs.data} from={from} />
        )}
      </div>
      <Footer />
    </div>
  );
};

/** A playlist made in TuneBox */
export const OwnPlaylistPage: React.FC<{ playlist: OwnPlaylist }> = ({ playlist }) => {
  const { navigate, isPlayingFrom, togglePlayFrom, renamePlaylist, moveInPlaylist, openContextMenu, displayName } = useApp();
  const { items: tracks, loading } = trackStore.useMany(playlist.trackIds);
  const [draft, setDraft] = useState<string | null>(null);
  const from = `playlist:${playlist.id}`;
  const missing = loading ? 0 : playlist.trackIds.length - tracks.length;

  const commit = () => {
    if (draft !== null) renamePlaylist(playlist.id, draft);
    setDraft(null);
  };

  return (
    <div className="page">
      <Hero
        type="Your playlist"
        imageUrl={tracks[0]?.coverUrl ?? ''}
        cover={<PlaylistCover trackIds={playlist.trackIds} width={300} />}
        title={
          draft === null ? (
            <span className="editable" title="Rename" {...pressable(() => setDraft(playlist.title))}>
              {playlist.title}
            </span>
          ) : (
            <input
              autoFocus
              className="title-input"
              aria-label="Playlist name"
              maxLength={80}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit();
                if (e.key === 'Escape') setDraft(null);
              }}
            />
          )
        }
      >
        <div className="detail-stats-row">
          <span className="detail-creator-strong">{displayName}</span>
          <span>{songCount(tracks)}</span>
        </div>
      </Hero>
      <div className="entity-body">
        <ActionBar
          label={playlist.title}
          playing={isPlayingFrom(from)}
          disabled={tracks.length === 0}
          onPlay={() => togglePlayFrom(from, tracks)}
          onMenu={(e) => openContextMenu(e, { kind: 'own-playlist', playlist })}
        />
        {playlist.trackIds.length === 0 ? (
          <Notice title="This playlist is empty" action="Find songs" onAction={() => navigate({ page: 'search' })}>
            Open the menu on any song and choose &ldquo;Add to playlist&rdquo;.
          </Notice>
        ) : (
          <TrackList
            tracks={tracks}
            from={from}
            playlistId={playlist.id}
            onMove={(id, to) => moveInPlaylist(playlist.id, id, tracks.filter((t) => t.id !== id)[to]?.id)}
          />
        )}
        {loading && <RowSkeletons count={3} />}
        <GoneNote count={missing} />
        <MoreLikeThese tracks={tracks} />
      </div>
      <Footer />
    </div>
  );
};

export const LikedPage: React.FC = () => {
  const { navigate, likedIds, isPlayingFrom, togglePlayFrom, displayName } = useApp();
  const { items: tracks, loading } = trackStore.useMany(likedIds);
  const missing = loading ? 0 : likedIds.length - tracks.length;

  return (
    <div className="page">
      <section className="detail-hero liked-hero">
        <div className="detail-cover">
          <div className="liked-songs-tile big">
            <HeartFilledIcon size={92} />
          </div>
        </div>
        <div className="detail-meta-col">
          <span className="detail-type">Your playlist</span>
          <h1 className="entity-h1">Liked Songs</h1>
          <div className="detail-stats-row">
            <span className="detail-creator-strong">{displayName}</span>
            <span>{songCount(tracks)}</span>
          </div>
        </div>
      </section>
      <div className="entity-body">
        <ActionBar
          label="Liked Songs"
          playing={isPlayingFrom('liked')}
          disabled={tracks.length === 0}
          onPlay={() => togglePlayFrom('liked', tracks)}
        />
        {likedIds.length === 0 ? (
          <Notice title="No liked songs yet" action="Find songs" onAction={() => navigate({ page: 'home' })}>
            Press the plus next to any song to keep it here.
          </Notice>
        ) : (
          <TrackList tracks={tracks} from="liked" />
        )}
        {loading && <RowSkeletons count={3} />}
        <GoneNote count={missing} />
        <MoreLikeThese tracks={tracks} />
      </div>
      <Footer />
    </div>
  );
};

const GoneNote: React.FC<{ count: number }> = ({ count }) =>
  count > 0 ? (
    <p className="gone-note">
      {count === 1 ? '1 song isn’t' : `${count} songs aren’t`} available right now.
    </p>
  ) : null;
