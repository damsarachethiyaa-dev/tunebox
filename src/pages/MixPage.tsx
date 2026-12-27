import React from 'react';
import { useApp } from '../context/AppContext';
import { mixByKey } from '../data/recommend';
import { songCount } from '../data/types';
import { useQuery } from '../hooks/useQuery';
import { HeroSkeleton, LoadError, Notice, RowSkeletons } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { ActionBar, Hero } from '../components/Hero';
import { MixCover } from '../components/MixCards';
import { TrackList } from '../components/TrackList';

export const MixPage: React.FC<{ mixKey: string }> = ({ mixKey }) => {
  const { signals, region, isPlayingFrom, togglePlayFrom, navigate } = useApp();
  const query = useQuery(`mix-page:${mixKey}`, () => mixByKey(mixKey, signals(), region));
  const mix = query.data;
  if (query.failed) return <LoadError onRetry={query.retry} />;
  if (mix === null) {
    return (
      <Notice title="This mix isn't ready" action="Go home" onAction={() => navigate({ page: 'home' })}>
        Listen to a few songs first, and TuneBox will make mixes for you.
      </Notice>
    );
  }
  if (!mix) {
    return (
      <div className="page">
        <HeroSkeleton />
        <div className="entity-body">
          <RowSkeletons />
        </div>
      </div>
    );
  }
  const from = `mix:${mixKey}`;
  return (
    <div className="page">
      <Hero type="Made for you" title={mix.title} imageUrl={mix.imageUrl} cover={<MixCover imageUrl={mix.imageUrl} label={mix.label} big={mix.big} />}>
        <div className="detail-stats-row">
          <span>{mix.about}</span>
          <span>{songCount(mix.tracks)}</span>
        </div>
      </Hero>
      <div className="entity-body">
        <ActionBar label={mix.title} playing={isPlayingFrom(from)} onPlay={() => togglePlayFrom(from, mix.tracks)} />
        <TrackList tracks={mix.tracks} from={from} />
      </div>
      <Footer />
    </div>
  );
};
