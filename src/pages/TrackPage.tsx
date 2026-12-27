import React from 'react';
import { useApp } from '../context/AppContext';
import { audius } from '../data/audius';
import { music } from '../data/music';
import { trackStore } from '../data/entities';
import { genreByName } from '../data/genres';
import { formatCount, formatDate, sourceName } from '../data/types';
import { pressable } from '../hooks/pressable';
import { useQuery } from '../hooks/useQuery';
import { TrackCard } from '../components/Cards';
import { HeroSkeleton, LoadError, Notice, ShelfSkeleton } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { ActionBar, Hero, LongText } from '../components/Hero';
import { CheckCircleFilledIcon, OpenLinkIcon, PlusCircleOutlineIcon } from '../components/Icons';
import { Shelf } from '../components/Shelf';

export const TrackPage: React.FC<{ id: string }> = ({ id }) => {
  const { navigate, currentTrack, isPlaying, playTrack, togglePlay, isLiked, toggleLikeTrack, openContextMenu } = useApp();
  const query = useQuery(`track:${id}`, async () => trackStore.get(id) ?? (await music.tracksByIds([id]))[0] ?? null);
  const track = query.data === undefined ? trackStore.get(id) : query.data;
  const more = useQuery(track?.artistId ? `artist-popular:${track.artistId}` : null, () => music.artistTracks(track!.artistId, 'plays'));
  const similar = useQuery(track?.genre ? `genre-songs:${track.genre}` : null, () => audius.trending(track!.genre, 40, 'month'));

  if (track === null) {
    return (
      <Notice title="We can't find that song" action="Go home" onAction={() => navigate({ page: 'home' })}>
        The artist may have removed it.
      </Notice>
    );
  }
  if (!track) return query.failed ? <LoadError onRetry={query.retry} /> : (
    <div className="page">
      <HeroSkeleton />
      <div className="entity-body">
        <ShelfSkeleton />
      </div>
    </div>
  );

  const isCurrent = currentTrack?.id === id;
  const liked = isLiked(id);
  const genre = genreByName(track.genre);
  const others = more.data?.filter((t) => t.id !== id);
  const facts: [string, string][] = [
    ['Mood', track.mood],
    ['Tempo', track.bpm ? `${Math.round(track.bpm)} BPM` : ''],
    ['Key', track.musicalKey],
    ['License', track.license || 'Open Music License'],
    ['Copyright', track.copyright],
  ];

  return (
    <div className="page">
      <Hero type="Song" title={track.title} imageUrl={track.thumbUrl} song={track}>
        <div className="detail-stats-row">
          <span className="detail-creator-strong" {...pressable(() => navigate({ page: 'artist', id: track.artistId }))}>
            {track.artist}
          </span>
          {track.durationStr && <span>{track.durationStr}</span>}
          {formatDate(track.released) && <span>{formatDate(track.released)}</span>}
          {track.plays > 0 && <span>{formatCount(track.plays)} {track.source === 'youtube' ? 'views' : 'plays'}</span>}
        </div>
      </Hero>
      <div className="entity-body">
        <ActionBar
          label={track.title}
          playing={isCurrent && isPlaying}
          onPlay={() => (isCurrent ? togglePlay() : playTrack(track, [track, ...(others ?? [])], `track:${id}`))}
          onMenu={(e) => openContextMenu(e, { kind: 'track', track })}
        >
          <button
            className="action-icon-btn"
            aria-label={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
            title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
            onClick={() => toggleLikeTrack(track)}
          >
            {liked ? <CheckCircleFilledIcon size={28} /> : <PlusCircleOutlineIcon size={28} />}
          </button>
          <a className="action-icon-btn" href={track.link} target="_blank" rel="noreferrer" title={`Open on ${sourceName(track.source)}`} aria-label={`Open on ${sourceName(track.source)}`}>
            <OpenLinkIcon size={24} />
          </a>
        </ActionBar>

        <LongText text={track.description} />
        <dl className="fact-list">
          {track.genre && (
            <div>
              <dt>Genre</dt>
              <dd>
                {genre ? (
                  <button className="text-link" onClick={() => navigate({ page: 'genre', id: genre.slug })}>
                    {track.genre}
                  </button>
                ) : (
                  track.genre
                )}
              </dd>
            </div>
          )}
          {facts.filter(([, value]) => value).map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        <Shelf
          title={`More from ${track.artist}`}
          query={{ ...more, data: track.artistId ? others : [] }}
          render={(t, all) => <TrackCard key={t.id} track={t} tracks={all} from={`artist:${track.artistId}`} />}
        />
        <Shelf
          title={`More ${track.genre}`}
          query={{ ...similar, data: !track.genre ? [] : similar.data?.filter((t) => t.id !== id && t.artistId !== track.artistId) }}
          render={(t, all) => <TrackCard key={t.id} track={t} tracks={all} from={`more:${track.genre}`} />}
        />
      </div>
      <Footer />
    </div>
  );
};
