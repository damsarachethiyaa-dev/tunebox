import React from 'react';
import { PlayButton } from './PlayPause';
import { hasLyrics } from '../data/lyrics';
import { SongThumb } from './Cover';
import { Marquee } from './Marquee';
import { useApp } from '../context/AppContext';
import { useProgress } from '../audio/progress';
import { formatTime } from '../data/types';
import { pressable } from '../hooks/pressable';
import { Scrubber } from './Scrubber';
import {
  CheckCircleFilledIcon,
  FullscreenIcon,
  MiniplayerIcon,
  LyricsMicIcon,
  NextIcon,
  NowPlayingViewIcon,
  PlusCircleOutlineIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  ShuffleIcon,
  VolumeHighIcon,
  VolumeMutedIcon,
} from './Icons';
import { SleepButton } from './SleepButton';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useSwipe } from '../hooks/useSwipe';

const REPEAT_LABEL = { off: 'Repeat: off', all: 'Repeat: all', one: 'Repeat: this song' } as const;

/** Song position with its two time labels; the only part of the player that redraws every second */
export const SongProgress: React.FC = () => {
  const { currentTrack, seek } = useApp();
  const seconds = useProgress();
  return (
    <div className="playback-bar-row">
      <span className="time-label right">{currentTrack ? formatTime(seconds) : '-:--'}</span>
      <Scrubber
        label="Song position"
        value={currentTrack ? seconds : 0}
        max={currentTrack?.durationSec ?? 1}
        step={5}
        valueText={currentTrack ? `${formatTime(seconds)} of ${currentTrack.durationStr}` : 'Nothing playing'}
        onChange={seek}
        glide
        disabled={!currentTrack}
      />
      <span className="time-label">{currentTrack ? currentTrack.durationStr : '-:--'}</span>
    </div>
  );
};

/** Shuffle, previous, play, next, repeat */
export const TransportControls: React.FC<{ large?: boolean }> = ({ large = false }) => {
  const { isPlaying, isLoadingSong, togglePlay, nextTrack, prevTrack, shuffle, toggleShuffle, repeat, cycleRepeat } =
    useApp();
  const small = large ? 22 : 17;
  return (
    <div className="player-controls-row">
      <button
        className={`ctrl-btn ctrl-extra ${shuffle ? 'active' : ''}`}
        aria-label="Shuffle"
        aria-pressed={shuffle}
        title={shuffle ? 'Shuffle: on' : 'Shuffle: off'}
        onClick={toggleShuffle}
      >
        <ShuffleIcon size={small} />
      </button>
      <button className="ctrl-btn ctrl-prev" aria-label="Previous" title="Previous" onClick={prevTrack}>
        <PrevIcon size={small} />
      </button>
      <PlayButton className="ctrl-play-circle" playing={isPlaying} loading={isLoadingSong} size={large ? 30 : 21} onClick={togglePlay} />
      <button className="ctrl-btn" aria-label="Next" title="Next" onClick={nextTrack}>
        <NextIcon size={small} />
      </button>
      <button
        className={`ctrl-btn ctrl-extra ${repeat !== 'off' ? 'active' : ''}`}
        aria-label={REPEAT_LABEL[repeat]}
        title={REPEAT_LABEL[repeat]}
        onClick={cycleRepeat}
      >
        <RepeatIcon size={small} />
        {repeat === 'one' && <span className="repeat-one">1</span>}
      </button>
    </div>
  );
};

export const NowPlayingBar: React.FC = () => {
  const {
    currentTrack,
    volume,
    isMuted,
    setVolume,
    toggleMute,
    isLiked,
    toggleLikeTrack,
    rightPanelMode,
    setRightPanelMode,
    setShowFullscreen,
    showMiniplayer,
    setShowMiniplayer,
    navigate,
    showToast,
    route,
    goBack,
    nextTrack,
    prevTrack,
  } = useApp();

  const liked = currentTrack ? isLiked(currentTrack.id) : false;
  const nowPlayingOpen = rightPanelMode === 'now-playing';
  const isMini = currentTrack?.source === 'youtube' ? rightPanelMode === 'hidden' : showMiniplayer;
  // On a phone the small player opens the big one
  const isPhone = useMediaQuery('(max-width: 640px)');
  const openSong = () => {
    if (isPhone) setShowFullscreen(true);
    else if (currentTrack) navigate({ page: 'track', id: currentTrack.id });
  };
  /** Everything in it that isn't a button of its own */
  const openFromGap = (e: React.MouseEvent) => {
    if (!(e.target as Element).closest('button, [role="button"], [role="slider"], .playback-bar-row')) openSong();
  };
  const swipe = useSwipe({ up: openSong, left: nextTrack, right: prevTrack });
  const needsTrack = (action: () => void) => () => (currentTrack ? action() : showToast('Play a song first', 'info'));

  return (
    <aside aria-label="Player" className="now-playing-bar" {...(isPhone && currentTrack ? { ...swipe, onClick: openFromGap } : {})}>
      <div className="player-left">
        {currentTrack && (
          <>
            <SongThumb
              track={currentTrack}
              alt={`Open ${currentTrack.title}`}
              className="player-cover"
              key={`cover-${currentTrack.id}`}
              {...pressable(openSong, `Open ${currentTrack.title}`)}
            />
            <div className="player-track-meta" key={`meta-${currentTrack.id}`}>
              <div className="player-track-title" {...pressable(openSong)}>
                <Marquee>{currentTrack.title}</Marquee>
              </div>
              <div className="player-track-artist" {...pressable(() => (isPhone ? openSong() : navigate({ page: 'artist', id: currentTrack.artistId })))}>
                {currentTrack.artist}
              </div>
            </div>
            <button
                className="action-icon-btn player-like"
                aria-label={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                onClick={() => toggleLikeTrack(currentTrack)}
              >
                {liked ? <CheckCircleFilledIcon size={20} /> : <PlusCircleOutlineIcon size={20} />}
            </button>
          </>
        )}
      </div>

      <div className="player-center">
        <TransportControls />
        <SongProgress />
      </div>

      <div className="player-right">
        {hasLyrics && (
          <button
            className={`ctrl-btn lyrics-btn ${route.page === 'lyrics' ? 'active' : ''}`}
            aria-label="Lyrics"
            title="Lyrics"
            aria-pressed={route.page === 'lyrics'}
            onClick={needsTrack(() => (route.page === 'lyrics' ? goBack() : navigate({ page: 'lyrics' })))}
          >
            <LyricsMicIcon size={18} />
          </button>
        )}
        <button
          className={`ctrl-btn ${nowPlayingOpen ? 'active' : ''}`}
          aria-label="Now playing view"
          title="Now playing view"
          aria-pressed={nowPlayingOpen}
          onClick={() => setRightPanelMode(nowPlayingOpen ? 'hidden' : 'now-playing')}
        >
          <NowPlayingViewIcon size={18} />
        </button>
        <button
          className={`ctrl-btn ${rightPanelMode === 'queue' ? 'active' : ''}`}
          aria-label="Queue"
          title="Queue"
          aria-pressed={rightPanelMode === 'queue'}
          onClick={() => setRightPanelMode(rightPanelMode === 'queue' ? 'hidden' : 'queue')}
        >
          <QueueIcon size={18} />
        </button>
        <SleepButton />
        <button
          className="ctrl-btn volume-btn"
          aria-label={isMuted ? 'Unmute' : 'Mute'}
          title={isMuted ? 'Unmute' : 'Mute'}
          onClick={toggleMute}
        >
          {isMuted ? <VolumeMutedIcon size={18} /> : <VolumeHighIcon size={18} />}
        </button>
        <div className="volume-slider-wrap">
          <Scrubber
            label="Volume"
            value={isMuted ? 0 : volume}
            max={1}
            step={0.05}
            valueText={`${Math.round((isMuted ? 0 : volume) * 100)}%`}
            onChange={setVolume}
            live
          />
        </div>
        <button
          className={`ctrl-btn mini-btn ${isMini ? 'active' : ''}`}
          aria-label="Miniplayer"
          title="Miniplayer"
          aria-pressed={isMini}
          onClick={needsTrack(() =>
            // A YouTube video has to stay in its own player: it floats in the corner once the panel is closed
            currentTrack?.source === 'youtube' ? setRightPanelMode(rightPanelMode === 'hidden' ? 'now-playing' : 'hidden') : setShowMiniplayer(!showMiniplayer)
          )}
        >
          <MiniplayerIcon size={18} />
        </button>
        <button
          className="ctrl-btn"
          aria-label="Full screen"
          title="Full screen"
          onClick={needsTrack(() => setShowFullscreen(true))}
        >
          <FullscreenIcon size={18} />
        </button>
      </div>
    </aside>
  );
};
