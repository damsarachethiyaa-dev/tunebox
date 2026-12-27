import React from 'react';
import { PlayPauseIcon } from './PlayPause';
import { SongThumb } from './Cover';
import { SortableList } from './SortableList';
import { useApp, useAppFact } from '../context/AppContext';
import { trackStore } from '../data/entities';
import { formatCount, formatDate, type Track } from '../data/types';
import { pressable } from '../hooks/pressable';
import {
  CheckCircleFilledIcon,
  ClockIcon,
  MoreDotsIcon,
  PlusCircleOutlineIcon,
  YouTubeIcon,
} from './Icons';

interface TrackListProps {
  tracks: Track[];
  /** Where this list is ("playlist:abc"), so its big play button and rows agree */
  from: string;
  /** Set inside one of your own playlists, so songs can be removed */
  playlistId?: string;
  /** Lets the songs be put in another order */
  onMove?: (id: string, to: number) => void;
  header?: boolean;
}

export const TrackList: React.FC<TrackListProps> = ({ tracks, from, playlistId, onMove, header = true }) => (
  <>
    {header && tracks.length > 0 && (
      <div className={`tracklist-header tracklist-grid-playlist ${onMove ? 'sortable' : ''}`}>
        <span style={{ textAlign: 'center' }}>#</span>
        <span>Title</span>
        <span className="track-col-album">Genre</span>
        <span className="track-col-date">Released</span>
        <span style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <ClockIcon size={16} />
        </span>
      </div>
    )}
    <div className="track-list">
      {onMove ? (
        <SortableList
          tracks={tracks}
          onMove={onMove}
          scroller=".main-panel"
          render={(track, i) => <TrackRow track={track} index={i} tracks={tracks} from={from} playlistId={playlistId} />}
        />
      ) : (
        tracks.map((track, i) => <TrackRow key={track.id} track={track} index={i} tracks={tracks} from={from} playlistId={playlistId} />)
      )}
    </div>
  </>
);

interface TrackRowProps {
  track: Track;
  index: number;
  tracks: Track[];
  from: string;
  playlistId?: string;
}

const TrackRow = React.memo<TrackRowProps>(({ track, index, tracks, from, playlistId }) => {
  const { playTrack, togglePlay, toggleLikeTrack, openContextMenu, navigate } = useApp();
  const isCurrent = useAppFact((app) => app.currentTrack?.id === track.id);
  const isRowPlaying = useAppFact((app) => app.isPlaying && app.currentTrack?.id === track.id);
  const liked = useAppFact((app) => app.isLiked(track.id));
  const menu = (e: React.MouseEvent) => openContextMenu(e, { kind: 'track', track, playlistId });
  const open = (e: React.SyntheticEvent, go: () => void) => {
    e.stopPropagation();
    trackStore.add([track]);
    go();
  };

  return (
    <div
      className={`track-row tracklist-grid-playlist ${isCurrent ? 'active' : ''}`}
      {...pressable(
        () => (isCurrent ? togglePlay() : playTrack(track, tracks, from)),
        `${isRowPlaying ? 'Pause' : 'Play'} ${track.title} by ${track.artist}`
      )}
      aria-current={isCurrent || undefined}
      onContextMenu={menu}
    >
      <div className="track-num-cell">
        {isRowPlaying ? (
          <span className="eq-bars" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        ) : (
          <span className="row-num-text" style={{ color: isCurrent ? 'var(--brand)' : undefined }}>
            {index + 1}
          </span>
        )}
        <span className="row-play-icon"><PlayPauseIcon playing={isRowPlaying} size={15} /></span>
      </div>

      <div className="track-main-cell">
        <SongThumb track={track} className="track-thumb" />
        <div className="track-title-stack">
          <div className={`track-title ${isCurrent ? 'playing' : ''}`}>
            <span
              className="text-link"
              {...pressable((e) => open(e, () => navigate({ page: 'track', id: track.id })))}
            >
              {track.title}
            </span>
          </div>
          <div className="track-sub-row">
            {track.explicit && <span className="explicit-tag" title="Explicit">E</span>}
            {track.source === 'youtube' && <YouTubeIcon size={14} aria-label="Plays on YouTube" className="source-mark" />}
            <span
              className="text-link"
              {...pressable((e) => open(e, () => navigate({ page: 'artist', id: track.artistId })))}
            >
              {track.artist}
            </span>
            {track.plays > 0 && <span className="track-plays">{formatCount(track.plays)} {track.source === 'youtube' ? 'views' : 'plays'}</span>}
          </div>
        </div>
      </div>

      <div className="track-sub-col track-col-album">{track.genre || (track.source === 'youtube' ? 'YouTube' : '')}</div>
      <div className="track-sub-col track-col-date">{formatDate(track.released)}</div>

      <div className="track-end-col">
        <button
          className={`track-like-btn ${liked ? 'liked' : ''}`}
          aria-label={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          onClick={(e) => {
            e.stopPropagation();
            toggleLikeTrack(track);
          }}
        >
          {liked ? <CheckCircleFilledIcon size={18} /> : <PlusCircleOutlineIcon size={18} />}
        </button>
        <span className="track-time">{track.durationStr}</span>
        <button className="track-like-btn" aria-label={`More options for ${track.title}`} onClick={menu}>
          <MoreDotsIcon size={20} />
        </button>
      </div>
    </div>
  );
});
TrackRow.displayName = 'TrackRow';
