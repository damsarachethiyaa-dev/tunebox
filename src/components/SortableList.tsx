import React, { useRef, useState } from 'react';
import type { Track } from '../data/types';
import { DragIcon } from './Icons';

interface SortableListProps {
  tracks: Track[];
  render: (track: Track, index: number) => React.ReactNode;
  /** `to` is the new place in this list */
  onMove: (id: string, to: number) => void;
  /** What scrolls around it, as a CSS selector */
  scroller: string;
}

/** Songs in an order you choose: drag one by its handle, or move it with the arrow keys */
export const SortableList: React.FC<SortableListProps> = ({ tracks, render, onMove, scroller: around }) => {
  const [drag, setDrag] = useState<{ id: string; from: number; to: number; dy: number; height: number } | null>(null);
  const start = useRef({ y: 0, scroll: 0 });
  const box = useRef<HTMLDivElement>(null);
  const scroller = () => box.current?.closest(around) ?? null;

  const begin = (e: React.PointerEvent, id: string, from: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const row = e.currentTarget.closest('.queue-spot') as HTMLElement;
    start.current = { y: e.clientY, scroll: scroller()?.scrollTop ?? 0 };
    setDrag({ id, from, to: from, dy: 0, height: row.offsetHeight });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const panel = scroller();
    if (panel) {
      // Near an edge the list moves along
      const { top, bottom } = panel.getBoundingClientRect();
      if (e.clientY > bottom - 48) panel.scrollTop += 10;
      else if (e.clientY < top + 48) panel.scrollTop -= 10;
    }
    const dy = e.clientY - start.current.y + (panel?.scrollTop ?? 0) - start.current.scroll;
    const to = Math.max(0, Math.min(tracks.length - 1, drag.from + Math.round(dy / drag.height)));
    setDrag({ ...drag, dy, to });
  };
  const end = () => {
    if (drag && drag.to !== drag.from) onMove(drag.id, drag.to);
    setDrag(null);
  };

  return (
    <div ref={box} className={drag ? 'queue-dragging' : undefined}>
      {tracks.map((track, i) => {
        const isDragged = drag?.id === track.id;
        const shift = !drag || isDragged ? 0 : i > drag.from && i <= drag.to ? -drag.height : i < drag.from && i >= drag.to ? drag.height : 0;
        return (
          <div
            key={track.id}
            className={`queue-spot ${isDragged ? 'dragged' : ''}`}
            style={isDragged ? { transform: `translateY(${drag.dy}px)` } : shift ? { transform: `translateY(${shift}px)` } : undefined}
          >
            {render(track, i)}
            <button
              className="queue-grip"
              aria-label={`Move ${track.title}, place ${i + 1} of ${tracks.length}`}
              title="Drag to move"
              onPointerDown={(e) => begin(e, track.id, i)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={() => setDrag(null)}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                if (!step || !tracks[i + step]) return;
                e.preventDefault();
                onMove(track.id, i + step);
              }}
            >
              <DragIcon size={18} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
