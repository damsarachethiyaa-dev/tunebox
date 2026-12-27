import React, { useLayoutEffect, useRef, useState } from 'react';

/** Text that slides gently to its end and back, only when it doesn't fit */
export const Marquee: React.FC<{ children: string }> = ({ children }) => {
  const box = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(0);
  useLayoutEffect(() => {
    const outer = box.current!;
    const measure = () => setOver(Math.max(0, (outer.firstElementChild as HTMLElement).offsetWidth - outer.clientWidth));
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(outer);
    return () => watcher.disconnect();
  }, [children]);
  const moves = over > 4;
  return (
    <span className={`marquee ${moves ? 'moves' : ''}`} ref={box} title={children}>
      <span style={moves ? ({ '--over': `${-over - 10}px`, '--time': `${7 + over / 22}s` } as React.CSSProperties) : undefined}>{children}</span>
    </span>
  );
};
