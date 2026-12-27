import React, { useRef, useState } from 'react';

interface ResizeHandleProps {
  label: string;
  /** Which side of the handle the panel is on */
  side: 'left' | 'right';
  width: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
  onReset: () => void;
}

const KEY_STEP = 16;

/** The gap between two panels: drag it, use the arrow keys, or double-click to reset */
export const ResizeHandle: React.FC<ResizeHandleProps> = ({ label, side, width, min, max, onResize, onReset }) => {
  const start = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const direction = side === 'left' ? 1 : -1;

  const finish = () => {
    start.current = null;
    setDragging(false);
    document.documentElement.classList.remove('resizing');
  };

  return (
    <div
      className={`resize-handle ${dragging ? 'dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(width)}
      aria-valuemin={min}
      aria-valuemax={Math.round(max)}
      title="Drag to resize, double-click to reset"
      tabIndex={0}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, width };
        setDragging(true);
        document.documentElement.classList.add('resizing');
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        onResize(start.current.width + (e.clientX - start.current.x) * direction);
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowRight' ? KEY_STEP : e.key === 'ArrowLeft' ? -KEY_STEP : 0;
        if (step) {
          e.preventDefault();
          onResize(width + step * direction);
        } else if (e.key === 'Enter') {
          onReset();
        }
      }}
    />
  );
};
