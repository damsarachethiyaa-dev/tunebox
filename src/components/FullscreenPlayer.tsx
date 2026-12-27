import React from 'react';
import { fit } from '../data/pictures';
import { useApp, type Route } from '../context/AppContext';
import { useSwipeOn } from '../hooks/useSwipe';
import { FullscreenLyrics } from './Lyrics';
import { VideoSlot } from './VideoStage';
import { SongProgress, TransportControls } from './NowPlayingBar';
import { CheckCircleFilledIcon, CloseIcon, PlusCircleOutlineIcon, TuneBoxWordmark } from './Icons';
import { SleepButton } from './SleepButton';

export const FullscreenPlayer: React.FC<{ closing?: boolean }> = ({ closing = false }) => {
  const { currentTrack, isPlaying, setShowFullscreen, nextTrack, prevTrack, navigate, isLiked, toggleLikeTrack } = useApp();
  useSwipeOn('.fullscreen-overlay, .video-stage', { down: () => setShowFullscreen(false), left: nextTrack, right: prevTrack });
  if (!currentTrack) return null;
  const liked = isLiked(currentTrack.id);
  const goTo = (route: Route) => () => {
    setShowFullscreen(false);
    navigate(route);
  };

  return (
    <div className={`fullscreen-overlay ${closing ? 'closing' : ''}`} role="dialog" aria-label="Full screen player">
      <div className="hero-backdrop" aria-hidden="true">
        <img referrerPolicy="no-referrer" src={currentTrack.coverUrl} alt="" />
      </div>
      <div className="fs-top">
        <TuneBoxWordmark height={26} playing={isPlaying} />
        <button
          autoFocus
          className="lib-icon-btn fs-close"
          aria-label="Exit full screen"
          title="Exit full screen"
          onClick={() => setShowFullscreen(false)}
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <div className="fs-track" key={currentTrack.id}>
        {currentTrack.source === 'youtube' ? (
          <VideoSlot place="fullscreen" />
        ) : (
          <img referrerPolicy="no-referrer" className={`fs-cover ${isPlaying ? 'playing' : ''}`} src={fit(currentTrack.artUrl, 640)} alt="" />
        )}
        <div className="fs-meta">
          {currentTrack.genre && <div className="fs-from">{currentTrack.genre}</div>}
          <h1 className="fs-title">{currentTrack.title}</h1>
          <button className="fs-artist" onClick={goTo({ page: 'artist', id: currentTrack.artistId })}>{currentTrack.artist}</button>
        </div>
        <FullscreenLyrics track={currentTrack} />
      </div>

      <div className="fs-controls">
        <SongProgress />
        <TransportControls large />
        <button
          className="ctrl-btn fs-like"
          aria-label={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          onClick={() => toggleLikeTrack(currentTrack)}
        >
          {liked ? <CheckCircleFilledIcon size={24} /> : <PlusCircleOutlineIcon size={24} />}
        </button>
        <SleepButton size={22} />
      </div>
    </div>
  );
};
