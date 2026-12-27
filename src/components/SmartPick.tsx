import React, { useEffect, useRef, useState } from 'react';
import { PlayPauseIcon } from './PlayPause';
import { useApp, useAppFact } from '../context/AppContext';
import { usePictures } from '../data/covers';
import { trackStore } from '../data/entities';
import { partOf } from '../data/moment';
import type { Track } from '../data/types';
import { pressable } from '../hooks/pressable';
import { Carousel } from './Carousel';
import { SongCover, useTint } from './Cover';
import { CheckCircleFilledIcon, NotForMeIcon, PlusCircleOutlineIcon, SparkleIcon } from './Icons';

const GREETING = ['Late night', 'Good morning', 'Good afternoon', 'Good evening'];
const LIT_MS = 4500;

interface Suggestion {
  track: Track;
  why: string;
}

/**
 * Songs to try, each with the reason. One card at a time is lit up; the light moves along the row,
 * waits on the card under the pointer, and stays with a suggestion while it plays.
 */
export const SmartPicks: React.FC<{ picks: Suggestion[] }> = ({ picks }) => {
  const { displayName, settings } = useApp();
  const playingId = useAppFact((app) => (app.isPlaying ? (app.currentTrack?.id ?? '') : ''));
  const [refused, setRefused] = useState<string[]>([]);
  const [lit, setLit] = useState(0);
  const [held, setHeld] = useState(false);
  const row = useRef<HTMLElement>(null);
  const shown = picks.filter((p) => !refused.includes(p.track.id));
  const count = shown.length;
  const playingAt = shown.findIndex((p) => p.track.id === playingId);
  const moves = !held && playingAt < 0 && count > 1 && !settings.calm;

  useEffect(() => {
    if (!moves || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      const box = row.current;
      if (!box || document.hidden) return;
      const area = box.getBoundingClientRect();
      if (area.bottom < 0 || area.top > window.innerHeight) return;
      // Only among the cards that can be seen, so the light never leaves the screen
      const cards = [...box.querySelectorAll('.pick-card')];
      const visible = Math.max(1, cards.filter((card) => card.getBoundingClientRect().right <= area.right + 8).length);
      setLit((now) => (now + 1) % visible);
    }, LIT_MS);
    return () => window.clearInterval(timer);
  }, [moves]);

  if (count === 0) return null;
  const litAt = playingAt >= 0 && !held ? playingAt : lit % count;
  return (
    <section className="shelf-section picks" ref={row} onPointerLeave={() => setHeld(false)}>
      <div className="shelf-header">
        <div>
          <div className="shelf-eyebrow">Songs to try, picked for you</div>
          <h2 className="shelf-title">
            {GREETING[partOf()]}, {displayName}
          </h2>
        </div>
      </div>
      <Carousel label="Songs to try">
        {shown.map((pick, i) => (
          <PickCard
            key={pick.track.id} pick={pick} lit={i === litAt} songs={shown.map((p) => p.track)}
            onPoint={() => {
              setHeld(true);
              setLit(i);
            }}
            onRefuse={() => setRefused((prev) => [...prev, pick.track.id])}
          />
        ))}
      </Carousel>
    </section>
  );
};

const PickCard: React.FC<{ pick: Suggestion; lit: boolean; songs: Track[]; onPoint: () => void; onRefuse: () => void }> = ({ pick: { track, why }, lit, songs, onPoint, onRefuse }) => {
  const { togglePlay, playTrack, toggleLikeTrack, hideTrack, navigate, openContextMenu } = useApp();
  const tint = useTint(usePictures(track).thumbUrl);
  const isCurrent = useAppFact((app) => app.currentTrack?.id === track.id);
  const playing = useAppFact((app) => app.isPlaying && app.currentTrack?.id === track.id);
  const liked = useAppFact((app) => app.isLiked(track.id));
  const press = (run: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    run();
  };
  const open = () => {
    trackStore.add([track]);
    navigate({ page: 'track', id: track.id });
  };
  return (
    <div
      className={`media-card pick-card ${lit ? 'lit' : ''}`}
      style={{ '--tint': tint } as React.CSSProperties}
      onPointerEnter={(e) => e.pointerType === 'mouse' && onPoint()}
      onContextMenu={(e) => openContextMenu(e, { kind: 'track', track })}
      {...pressable(open, `${track.title}, ${track.artist}. ${why}`)}
    >
      <div className="media-cover-wrap">
        <SongCover track={track} />
        <span className="pick-badge">
          <SparkleIcon size={12} />
          {playing ? 'Playing' : 'Try this'}
        </span>
        <span className="pick-tools">
          <button aria-label={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'} title={liked ? 'Liked' : 'Like'} onClick={press(() => toggleLikeTrack(track))}>
            {liked ? <CheckCircleFilledIcon size={18} /> : <PlusCircleOutlineIcon size={18} />}
          </button>
          <button
            aria-label={`Not for me: ${track.title}`} title="Not for me"
            onClick={press(() => {
              hideTrack(track);
              onRefuse();
            })}
          >
            <NotForMeIcon size={18} />
          </button>
        </span>
        <button className={`card-play-fab ${playing ? 'playing' : ''}`} aria-label={`${playing ? 'Pause' : 'Play'} ${track.title}`} onClick={press(() => (isCurrent ? togglePlay() : playTrack(track, songs, 'picks')))}>
          <PlayPauseIcon playing={playing} size={22} />
        </button>
      </div>
      <p className="media-card-title">{track.title}</p>
      <div className="media-card-sub">{track.artist}</div>
      <div className="pick-why">{why}</div>
    </div>
  );
};
