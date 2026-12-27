import React from 'react';
import { PlayPauseIcon } from './PlayPause';
import { useApp } from '../context/AppContext';
import type { Track } from '../data/types';
import { SongCover } from './Cover';
import { Pic } from './Pic';
import { MoreDotsIcon, ShuffleIcon } from './Icons';

interface HeroProps {
  type: string;
  title: React.ReactNode;
  imageUrl: string;
  /** Something else to show as the cover */
  cover?: React.ReactNode;
  /** The song whose cover it is */
  song?: Track;
  children?: React.ReactNode;
}

/** Page header: the cover, softly blurred behind itself, so every page takes on its own colors */
export const Hero: React.FC<HeroProps> = ({ type, title, imageUrl, song, cover, children }) => (
  <section className="detail-hero with-backdrop">
    <div className="hero-backdrop" aria-hidden="true">
      {imageUrl && <Pic src={imageUrl} width={240} />}
    </div>
    <div className="detail-cover">
      {cover ?? (song ? <SongCover track={song} big /> : <Pic src={imageUrl} width={480} />)}
    </div>
    <div className="detail-meta-col">
      <span className="detail-type">{type}</span>
      <h1 className="entity-h1">{title}</h1>
      {children}
    </div>
  </section>
);

interface ActionBarProps {
  playing: boolean;
  label: string;
  onPlay: () => void;
  disabled?: boolean;
  onMenu?: (e: React.MouseEvent) => void;
  children?: React.ReactNode;
}

export const ActionBar: React.FC<ActionBarProps> = ({ playing, label, onPlay, disabled, onMenu, children }) => {
  const { shuffle, toggleShuffle } = useApp();
  return (
    <div className="entity-action-bar">
      <div className="entity-action-left">
        <button
          className="big-play-btn"
          aria-label={`${playing ? 'Pause' : 'Play'} ${label}`}
          disabled={disabled}
          onClick={onPlay}
        >
          <PlayPauseIcon playing={playing} size={26} />
        </button>
        <button
          className={`action-icon-btn ${shuffle ? 'active' : ''}`}
          aria-label="Shuffle"
          aria-pressed={shuffle}
          title={shuffle ? 'Shuffle: on' : 'Shuffle: off'}
          onClick={toggleShuffle}
        >
          <ShuffleIcon size={26} />
        </button>
        {children}
        {onMenu && (
          <button className="action-icon-btn" aria-label={`More options for ${label}`} onClick={onMenu}>
            <MoreDotsIcon size={28} />
          </button>
        )}
      </div>
    </div>
  );
};

/** Artist bios and song notes: keeps line breaks, and folds away when long */
export const LongText: React.FC<{ text: string }> = ({ text }) => {
  const [open, setOpen] = React.useState(false);
  if (!text) return null;
  const long = text.length > 280 || text.split('\n').length > 5;
  return (
    <div className="long-text">
      <p className={long && !open ? 'folded' : ''}>{text}</p>
      {long && <button onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show more'}</button>}
    </div>
  );
};
