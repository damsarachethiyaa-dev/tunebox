import React from 'react';
import { TuneBoxMark } from './Icons';

/** Grey placeholders in the shape of what is coming */
export const CardSkeletons: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="media-card skeleton" aria-hidden="true">
        <div className="media-cover-wrap bone" />
        <div className="bone line" />
        <div className="bone line short" />
      </div>
    ))}
  </>
);

/** A whole row on its way, title included */
export const ShelfSkeleton: React.FC<{ title?: string; count?: number }> = ({ title, count = 8 }) => (
  <section className="shelf-section" role="status" aria-label="Loading">
    <div className="shelf-header">{title ? <h2 className="shelf-title">{title}</h2> : <div className="bone line heading" />}</div>
    <div className="shelf-carousel still">
      <CardSkeletons count={count} />
    </div>
  </section>
);

/** Big picture cards on their way */
export const TallSkeletons: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="tall-cards-grid" role="status" aria-label="Loading">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="tall-card-wrap" aria-hidden="true">
        <div className="bone line short" />
        <div className="tall-card bone" />
      </div>
    ))}
  </div>
);

/** A card of the side panel on its way */
export const PanelSkeleton: React.FC<{ kind: 'lyrics' | 'artist' }> = ({ kind }) => (
  <div className={`np-info-card panel-skeleton ${kind}`} role="status" aria-label="Loading">
    {kind === 'artist' && <div className="bone picture" />}
    <div className="np-info-card-body" aria-hidden="true">
      <div className="bone line short" />
      <div className="bone line" />
      <div className="bone line" />
    </div>
  </div>
);

export const RowSkeletons: React.FC<{ count?: number }> = ({ count = 8 }) => (
  <div role="status" aria-label="Loading songs">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="row-skeleton skeleton" aria-hidden="true">
        <div className="bone square" />
        <div className="bone line" />
      </div>
    ))}
  </div>
);

export const HeroSkeleton: React.FC = () => (
  <section className="detail-hero skeleton" aria-hidden="true">
    <div className="detail-cover bone" />
    <div className="detail-meta-col" style={{ flex: 1 }}>
      <div className="bone line short" />
      <div className="bone line title" />
      <div className="bone line" />
    </div>
  </section>
);

interface NoticeProps {
  title: string;
  children?: React.ReactNode;
  action?: string;
  onAction?: () => void;
}
export const Notice: React.FC<NoticeProps> = ({ title, children, action, onAction }) => (
  <div className="empty-note">
    <TuneBoxMark size={60} />
    <h2>{title}</h2>
    {children && <p>{children}</p>}
    {action && (
      <button className="btn-accent-pill" onClick={onAction}>
        {action}
      </button>
    )}
  </div>
);

export const LoadError: React.FC<{ onRetry: () => void }> = ({ onRetry }) => (
  <Notice title="This didn't load" action="Try again" onAction={onRetry}>
    Check your internet connection. The music service may also be busy for a moment.
  </Notice>
);
