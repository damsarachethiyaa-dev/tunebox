import React from 'react';
import { PlayPauseIcon } from './PlayPause';
import { useApp, useAppFact } from '../context/AppContext';
import { music } from '../data/music';
import { formatCount, type Artist, type Collection, type OwnPlaylist, type Track } from '../data/types';
import { trackStore } from '../data/entities';
import { pressable } from '../hooks/pressable';
import { SongCover } from './Cover';
import { ArtistPic, Pic } from './Pic';
import { PlaylistCover } from './PlaylistCover';
import { YouTubeIcon } from './Icons';

interface CardProps {
  title: string;
  subtitle: string;
  imageUrl: string;
  /** The song whose cover it is, instead of a picture */
  song?: Track;
  /** The artist whose photo it is. Artists are round, so they stand apart from songs and albums. */
  artist?: Artist;
  /** Something else to show as the cover */
  cover?: React.ReactNode;
  /** Marks songs that play in YouTube's player */
  youtube?: boolean;
  playing: boolean;
  onOpen: () => void;
  onPlay: () => void;
  onMenu?: (e: React.MouseEvent) => void;
}

const Card: React.FC<CardProps> = ({ title, subtitle, imageUrl, song, artist, cover, youtube, playing, onOpen, onPlay, onMenu }) => (
  <div className="media-card" onContextMenu={onMenu} {...pressable(onOpen, `${title}, ${subtitle}`)}>
    <div className={`media-cover-wrap ${artist ? 'round' : ''}`}>
      {cover ?? (song ? (
        <SongCover track={song} />
      ) : artist ? (
        <ArtistPic artist={artist} width={240} className="media-cover-img" />
      ) : (
        <Pic src={imageUrl} width={240} className="media-cover-img" />
      ))}
      {youtube && (
        <span className="source-tag" title="Plays on YouTube">
          <YouTubeIcon size={16} />
        </span>
      )}
      <button
        className={`card-play-fab ${playing ? 'playing' : ''}`}
        aria-label={`${playing ? 'Pause' : 'Play'} ${title}`}
        onClick={(e) => {
          e.stopPropagation();
          onPlay();
        }}
      >
        <PlayPauseIcon playing={playing} size={22} />
      </button>
    </div>
    <p className="media-card-title">{title}</p>
    <div className="media-card-sub">{subtitle}</div>
  </div>
);

/** `tracks` is the row the card sits in, so playing one carries on through the others */
const TrackCardNow: React.FC<{ track: Track; tracks: Track[]; from: string }> = ({ track, tracks, from }) => {
  const { navigate, playTrack, togglePlay, openContextMenu } = useApp();
  const isCurrent = useAppFact((app) => app.currentTrack?.id === track.id);
  const playing = useAppFact((app) => app.isPlaying && app.currentTrack?.id === track.id);
  return (
    <Card
      title={track.title}
      subtitle={track.artist}
      imageUrl={track.coverUrl}
      song={track}
      youtube={track.source === 'youtube'}
      playing={playing}
      onOpen={() => {
        trackStore.add([track]);
        navigate({ page: 'track', id: track.id });
      }}
      onPlay={() => (isCurrent ? togglePlay() : playTrack(track, tracks, from))}
      onMenu={(e) => openContextMenu(e, { kind: 'track', track })}
    />
  );
};

const ArtistCardNow: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { navigate, togglePlayFrom, openContextMenu } = useApp();
  const from = `artist:${artist.id}`;
  const playing = useAppFact((app) => app.isPlayingFrom(from));
  return (
    <Card
      title={artist.name}
      subtitle={artist.followers > 0 ? `${formatCount(artist.followers)} ${artist.source === 'youtube' ? 'subscribers' : 'followers'}` : 'Artist'}
      imageUrl={artist.imageUrl}
      artist={artist}
      playing={playing}
      onOpen={() => navigate({ page: 'artist', id: artist.id })}
      onPlay={() => togglePlayFrom(from, () => music.artistTracks(artist.id))}
      onMenu={(e) => openContextMenu(e, { kind: 'artist', artist })}
    />
  );
};

const CollectionCardNow: React.FC<{ collection: Collection; subtitle?: string }> = ({ collection, subtitle }) => {
  const { navigate, togglePlayFrom, openContextMenu } = useApp();
  const from = `${collection.kind}:${collection.id}`;
  const playing = useAppFact((app) => app.isPlayingFrom(from));
  return (
    <Card
      title={collection.title}
      subtitle={subtitle ?? `${collection.kind === 'album' ? 'Album' : 'Playlist'} by ${collection.creator}`}
      imageUrl={collection.coverUrl}
      playing={playing}
      onOpen={() => navigate({ page: collection.kind, id: collection.id })}
      onPlay={() => togglePlayFrom(from, () => music.collectionTracks(collection.id))}
      onMenu={(e) => openContextMenu(e, { kind: 'collection', collection })}
    />
  );
};

const OwnPlaylistCardNow: React.FC<{ playlist: OwnPlaylist }> = ({ playlist }) => {
  const { navigate, togglePlayFrom, openContextMenu } = useApp();
  const from = `playlist:${playlist.id}`;
  const playing = useAppFact((app) => app.isPlayingFrom(from));
  return (
    <Card
      title={playlist.title}
      subtitle={`${playlist.trackIds.length} ${playlist.trackIds.length === 1 ? 'song' : 'songs'}`}
      imageUrl=""
      cover={<PlaylistCover trackIds={playlist.trackIds} width={240} />}
      playing={playing}
      onOpen={() => navigate({ page: 'playlist', id: playlist.id })}
      onPlay={() => togglePlayFrom(from, () => trackStore.load(playlist.trackIds))}
      onMenu={(e) => openContextMenu(e, { kind: 'own-playlist', playlist })}
    />
  );
};

/* Drawn again only when their own song, artist or place changes */
export const TrackCard = React.memo(TrackCardNow);
export const ArtistCard = React.memo(ArtistCardNow);
export const CollectionCard = React.memo(CollectionCardNow);
export const OwnPlaylistCard = React.memo(OwnPlaylistCardNow);
