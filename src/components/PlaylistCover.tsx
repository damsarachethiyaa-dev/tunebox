import React from 'react';
import { usePictures } from '../data/covers';
import { trackStore } from '../data/entities';
import type { Track } from '../data/types';
import { useQuery } from '../hooks/useQuery';
import { useApp } from '../context/AppContext';
import { songsLike } from '../data/recommend';
import { TrackCard } from './Cards';
import { SongCover } from './Cover';
import { PlaylistNoteIcon } from './Icons';
import { Pic } from './Pic';
import { Shelf } from './Shelf';

const Quarter: React.FC<{ track: Track; width: number }> = ({ track, width }) => <Pic src={usePictures(track).coverUrl} width={width} />;

/** The cover of a playlist made here: four of its songs, or its first one, always as square covers */
export const PlaylistCover: React.FC<{ trackIds: string[]; width: number; className?: string }> = ({ trackIds, width, className = '' }) => {
  const { items } = trackStore.useMany(trackIds.slice(0, 4));
  return (
    <span className={`playlist-cover ${items.length >= 4 ? 'four' : ''} ${className}`}>
      {items.length >= 4 ? (
        items.map((track) => <Quarter key={track.id} track={track} width={width / 2} />)
      ) : items[0] ? (
        <SongCover track={items[0]} big={width > 240} />
      ) : (
        <PlaylistNoteIcon size={Math.max(18, Math.min(72, width / 3))} />
      )}
    </span>
  );
};

/** Under a playlist: songs that would fit in it */
export const MoreLikeThese: React.FC<{ tracks: Track[] }> = ({ tracks }) => {
  const { signals, region } = useApp();
  const seed = tracks[0];
  const have = new Set(tracks.map((t) => t.id));
  const query = useQuery(seed ? `more-like:${seed.id}` : null, () => songsLike(seed, signals(), region, 20));
  if (!seed) return null;
  return (
    <Shelf
      title="Songs that go with these"
      eyebrow="Picked for you"
      query={{ ...query, data: query.data?.filter((t) => !have.has(t.id)) }}
      render={(t, all) => <TrackCard key={t.id} track={t} tracks={all} from={`more-like:${seed.id}`} />}
    />
  );
};
