import React from 'react';
import { PlayPauseIcon } from './PlayPause';
import { useApp, useAppFact } from '../context/AppContext';
import { songsLike, type Mix } from '../data/recommend';
import { music } from '../data/music';
import type { Artist, Collection } from '../data/types';
import { pressable } from '../hooks/pressable';
import { useTint } from './Cover';
import { Pic, useArtistPhoto } from './Pic';
import { TuneBoxMark } from './Icons';

/** A cover TuneBox makes itself: the artist's photo, a band in its color and what it is */
export const MixCover: React.FC<{ imageUrl: string; label: string; big: string; radio?: boolean }> = ({ imageUrl, label, big, radio }) => {
  const tint = useTint(imageUrl);
  return (
    <span className={`mix-cover ${radio ? 'radio' : ''}`} style={{ '--tint': tint } as React.CSSProperties}>
      {imageUrl ? <Pic src={imageUrl} width={240} className="media-cover-img" /> : <span className="media-cover-img pic-wait" />}
      <TuneBoxMark size={22} />
      <span className="mix-band">
        <span>{label}</span>
        <strong>{big}</strong>
      </span>
    </span>
  );
};

interface MadeCardProps {
  title: string;
  subtitle: string;
  cover: React.ReactNode;
  playing: boolean;
  onOpen: () => void;
  onPlay: () => void;
}
const MadeCard: React.FC<MadeCardProps> = ({ title, subtitle, cover, playing, onOpen, onPlay }) => (
  <div className="media-card" {...pressable(onOpen, `${title}, ${subtitle}`)}>
    <div className="media-cover-wrap">
      {cover}
      <button
        className={`card-play-fab ${playing ? 'playing' : ''}`}
        aria-label={`${playing ? 'Pause' : 'Play'} ${title}`}
        onClick={(e) => {
          e.stopPropagation();
          onPlay();
        }}
      >
        <PlayPauseIcon playing={playing} size={22} />
      </button>
    </div>
    <p className="media-card-title">{title}</p>
    <div className="media-card-sub two">{subtitle}</div>
  </div>
);

const MixCardNow: React.FC<{ mix: Mix }> = ({ mix }) => {
  const { navigate, togglePlayFrom } = useApp();
  const from = `mix:${mix.key}`;
  const playing = useAppFact((app) => app.isPlayingFrom(from));
  return (
    <MadeCard
      title={mix.title}
      subtitle={mix.about}
      cover={<MixCover imageUrl={mix.imageUrl} label={mix.label} big={mix.big} />}
      playing={playing}
      onOpen={() => navigate({ page: 'section', id: from })}
      onPlay={() => togglePlayFrom(from, mix.tracks)}
    />
  );
};

/** Endless music around one artist */
const StationCardNow: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { navigate, togglePlayFrom, signals, region } = useApp();
  const photo = useArtistPhoto(artist);
  const from = `station:${artist.id}`;
  const playing = useAppFact((app) => app.isPlayingFrom(from));
  return (
    <MadeCard
      title={`${artist.name} Radio`}
      subtitle={`${artist.name} and artists like them`}
      cover={<MixCover imageUrl={photo} label="Radio" big={artist.name} radio />}
      playing={playing}
      onOpen={() => navigate({ page: 'artist', id: artist.id })}
      onPlay={() =>
        togglePlayFrom(from, async () => {
          const [seed] = await music.artistTracks(artist.id, 'plays', 5);
          return seed ? [seed, ...(await songsLike(seed, signals(), region))] : [];
        })
      }
    />
  );
};

/** The best of one artist, in one place */
const ThisIsCardNow: React.FC<{ artist: Artist }> = ({ artist }) => {
  const { togglePlayFrom, navigate } = useApp();
  const photo = useArtistPhoto(artist);
  const from = `this-is:${artist.id}`;
  const playing = useAppFact((app) => app.isPlayingFrom(from));
  return (
    <MadeCard
      title={`This is ${artist.name}`}
      subtitle="The essential songs, all in one place."
      cover={<MixCover imageUrl={photo} label="This is" big={artist.name} />}
      playing={playing}
      onOpen={() => navigate({ page: 'section', id: `songs:${artist.id}` })}
      onPlay={() => togglePlayFrom(from, () => music.artistTracks(artist.id, 'plays', 30))}
    />
  );
};

/** A big picture card */
const FeatureCardNow: React.FC<{ collection: Collection; reason: string }> = ({ collection, reason }) => {
  const { navigate, togglePlayFrom } = useApp();
  const from = `${collection.kind}:${collection.id}`;
  const playing = useAppFact((app) => app.isPlayingFrom(from));
  return (
    <div className="tall-card-wrap">
      <span className="tall-card-eyebrow">{reason}</span>
      <div className="tall-card" {...pressable(() => navigate({ page: collection.kind, id: collection.id }), collection.title)}>
        <Pic src={collection.coverUrl} width={600} className="tall-card-bg" />
        <div className="tall-card-tint" />
        <div className="tall-card-top">
          <Pic src={collection.thumbUrl} width={64} className="tall-card-mini" />
          <div>
            <h3 className="tall-card-title">{collection.title}</h3>
            <div className="tall-card-meta">
              {collection.kind === 'album' ? 'Album' : 'Playlist'} by {collection.creator}
            </div>
          </div>
        </div>
        <div className="tall-card-bottom">
          <span className="tall-card-caption">{collection.trackCount > 0 ? `${collection.trackCount} songs` : ''}</span>
          <button
            className="tall-card-play"
            aria-label={`${playing ? 'Pause' : 'Play'} ${collection.title}`}
            onClick={(e) => {
              e.stopPropagation();
              togglePlayFrom(from, () => music.collectionTracks(collection.id));
            }}
          >
            <PlayPauseIcon playing={playing} size={20} />
          </button>
        </div>
      </div>
    </div>
  );
};

/* Drawn again only when their own song, artist or place changes */
export const MixCard = React.memo(MixCardNow);
export const StationCard = React.memo(StationCardNow);
export const ThisIsCard = React.memo(ThisIsCardNow);
export const FeatureCard = React.memo(FeatureCardNow);
