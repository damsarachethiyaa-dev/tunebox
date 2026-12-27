import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons';

/** A sideways row of cards, with arrows that appear on hover when there is more to see */
export const Carousel: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    const left = row.scrollLeft > 4;
    const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 4;
    setMore((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (rowRef.current) observer.observe(rowRef.current);
    return () => observer.disconnect();
  }, [measure, children]);

  const page = (direction: 1 | -1) => {
    const row = rowRef.current;
    row?.scrollBy({ left: direction * row.clientWidth * 0.8 });
  };

  return (
    <div className="carousel" role="group" aria-label={label}>
      <div className="shelf-carousel" ref={rowRef} onScroll={measure}>
        {children}
      </div>
      {more.left && (
        <button className="carousel-arrow left" aria-label={`Scroll ${label} back`} onClick={() => page(-1)}>
          <ChevronLeftIcon size={18} />
        </button>
      )}
      {more.right && (
        <button className="carousel-arrow right" aria-label={`Scroll ${label} forward`} onClick={() => page(1)}>
          <ChevronRightIcon size={18} />
        </button>
      )}
    </div>
  );
};
