import React, { useEffect, useRef, useState } from 'react';

interface ScrubberProps {
  label: string;
  value: number;
  max: number;
  step: number;
  valueText: string;
  onChange: (value: number) => void;
  /** Report every move (volume) instead of only when let go (song position) */
  live?: boolean;
  /** Glide between one-second ticks */
  glide?: boolean;
  disabled?: boolean;
}

/** Draggable bar for song position and volume; also works with the arrow keys */
export const Scrubber: React.FC<ScrubberProps> = ({
  label,
  value,
  max,
  step,
  valueText,
  onChange,
  live = false,
  glide = false,
  disabled = false,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragValue, setDragValue] = useState<number | null>(null);

  // Ticks glide; seeking and song changes jump straight there
  const previous = useRef(value);
  const ticking = glide && dragValue === null && Math.abs(value - previous.current) <= 1;
  useEffect(() => {
    previous.current = value;
  }, [value]);

  const shown = dragValue ?? value;
  const pct = max > 0 ? Math.max(0, Math.min(100, (shown / max) * 100)) : 0;

  const valueAt = (clientX: number): number => {
    const rect = trackRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * max;
  };

  const move = (e: React.PointerEvent) => {
    const next = valueAt(e.clientX);
    setDragValue(next);
    if (live) onChange(next);
  };

  return (
    <div
      ref={trackRef}
      className={`scrub-track ${dragValue !== null ? 'dragging' : ''}`}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      aria-valuemin={0}
      aria-valuemax={Math.round(max * 100) / 100}
      aria-valuenow={Math.round(shown * 100) / 100}
      aria-valuetext={valueText}
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => {
        if (dragValue !== null) move(e);
      }}
      onPointerUp={(e) => {
        if (dragValue === null) return;
        onChange(valueAt(e.clientX));
        setDragValue(null);
      }}
      onPointerCancel={() => setDragValue(null)}
      onKeyDown={(e) => {
        if (disabled) return;
        const next = {
          ArrowRight: value + step,
          ArrowUp: value + step,
          ArrowLeft: value - step,
          ArrowDown: value - step,
          Home: 0,
          End: max,
        }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        onChange(Math.max(0, Math.min(max, next)));
      }}
    >
      <div className="scrub-rail">
        <div className="scrub-clip">
          <div className={`scrub-fill ${ticking ? 'ticking' : ''}`} style={{ transform: `translateX(${pct - 100}%)` }} />
        </div>
        <div className={`scrub-carrier ${ticking ? 'ticking' : ''}`} style={{ transform: `translateX(${pct}%)` }}>
          <span className="scrub-thumb" />
        </div>
      </div>
    </div>
  );
};
