import React from 'react';

/** Two halves that are a triangle together, or two bars apart. Same points in both, so one turns into the other. */
const SHAPES = {
  play: ['M7 5L13.2 8.6L13.2 15.4L7 19Z', 'M13.2 8.6L19 12L19 12L13.2 15.4Z'],
  pause: ['M7 5.5L9 5.5L9 18.5L7 18.5Z', 'M15 5.5L17 5.5L17 18.5L15 18.5Z'],
};

export const PlayPauseIcon: React.FC<{ playing: boolean; size?: number }> = ({ playing, size = 24 }) => (
  <svg className="play-pause" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" aria-hidden="true">
    {SHAPES[playing ? 'pause' : 'play'].map((d, i) => (
      // The attribute is for browsers that can't animate the shape; they switch at once
      <path key={i} d={d} style={{ d: `path("${d}")` } as React.CSSProperties} />
    ))}
  </svg>
);

/** The main play button: a light runs around it while a song loads, and it pulses once when music starts */
export const PlayButton: React.FC<{ className: string; playing: boolean; loading: boolean; size: number; onClick: () => void }> = ({ className, playing, loading, size, onClick }) => {
  const busy = playing && loading;
  return (
    <button className={`${className} play-main ${playing ? 'on' : ''} ${busy ? 'busy' : ''}`} aria-busy={busy} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'} onClick={onClick}>
      {playing && !loading && <span className="play-pulse" />}
      <svg className="play-ring" aria-hidden="true">
        <rect className="play-ring-track" pathLength={100} />
        <rect className="play-ring-light" pathLength={100} />
      </svg>
      <PlayPauseIcon playing={playing} size={size} />
    </button>
  );
};
