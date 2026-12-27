import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import type { Query } from '../hooks/useQuery';
import { Carousel } from './Carousel';
import { CardSkeletons } from './Feedback';

interface ShelfProps<T> {
  title: string;
  eyebrow?: string;
  /** Opens the full list */
  sectionId?: string;
  query: Query<T[]>;
  limit?: number;
  render: (item: T, all: T[]) => React.ReactNode;
}

/** A titled row of cards. Hides itself if there turns out to be nothing to show. */
export function Shelf<T>({ title, eyebrow, sectionId, query, limit = 14, render }: ShelfProps<T>) {
  const { navigate } = useApp();
  const { data, failed } = query;
  // The same list each time, so its cards needn't be drawn again
  const shown = useMemo(() => data?.slice(0, limit), [data, limit]);
  if (failed || data?.length === 0) return null;

  return (
    <section className="shelf-section">
      <div className="shelf-header">
        <div>
          {eyebrow && <div className="shelf-eyebrow">{eyebrow}</div>}
          <h2 className="shelf-title">{title}</h2>
        </div>
        {sectionId && (
          <button className="shelf-show-all" onClick={() => navigate({ page: 'section', id: sectionId })}>
            Show all
          </button>
        )}
      </div>
      <Carousel label={title}>{shown ? shown.map((item) => render(item, shown)) : <CardSkeletons />}</Carousel>
    </section>
  );
}
