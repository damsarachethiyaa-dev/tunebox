import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { artistStore, trackStore } from '../data/entities';
import { languageName } from '../data/names';
import { buildTaste, loadSignals, shares, topArtists as favourites, UNKNOWN_LANGUAGE } from '../data/taste';
import { ArtistCard, OwnPlaylistCard } from '../components/Cards';
import { Avatar } from '../components/Avatar';
import { Carousel } from '../components/Carousel';
import { tintOf } from '../components/Cover';
import { Notice, RowSkeletons, ShelfSkeleton } from '../components/Feedback';
import { Footer } from '../components/Footer';
import { CameraIcon, CloseIcon, PencilIcon, SettingsGearIcon } from '../components/Icons';
import { TrackList } from '../components/TrackList';
import { partOf } from '../data/moment';
import { formatCount } from '../data/types';
import { pressable } from '../hooks/pressable';

/** What recommendations go by, so it's no mystery, and a way to start over */
const YourTaste: React.FC = () => {
  const { history, likedIds, library, ownPlaylists, signals, forgetHistory, showToast } = useApp();
  const [ready, setReady] = useState(0);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    let current = true;
    void loadSignals(signals()).then(() => current && setReady((n) => n + 1));
    return () => {
      current = false;
    };
  }, [signals, history, likedIds, library, ownPlaylists]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `ready` means the songs behind it have arrived
  const taste = useMemo(() => buildTaste(signals()), [signals, ready]);
  const rows: [string, [string, number][]][] = [
    ['Styles', shares(taste.genres).slice(0, 5)],
    ['Languages', shares(taste.languages).slice(0, 4).map(([code, share]) => [code === UNKNOWN_LANGUAGE ? 'Not listed' : languageName(code), share])],
  ];
  const parts = [1, 2, 3, 0].map((n) => history.reduce((sum, h) => sum + (h.parts.some(Boolean) ? h.parts[n] : partOf(h.last) === n ? h.count : 0), 0));
  const busiest = Math.max(1, ...parts);
  const artists = favourites(taste, 5).map((a) => a.name);
  if (taste.strength === 0) {
    return ready === 0 && history.length + likedIds.length + library.length > 0 ? (
      <section className="shelf-section taste" role="status" aria-label="Loading">
        <h2 className="shelf-title">Your taste</h2>
        <div className="taste-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="taste-card bone" style={{ height: 150 }} />
          ))}
        </div>
      </section>
    ) : null;
  }

  return (
    <section className="shelf-section taste">
      <h2 className="shelf-title">Your taste</h2>
      <p className="page-intro taste-intro">
        TuneBox learns this from songs you finish or skip, likes and follows. It stays on this device.
        {artists.length > 0 && ` Favorites right now: ${artists.join(', ')}.`}
      </p>
      <div className="taste-grid">
        {rows.filter(([, values]) => values.length > 0).map(([title, values]) => (
          <div key={title} className="taste-card">
            <h3>{title}</h3>
            {values.map(([name, share]) => (
              <div key={name} className="taste-row">
                <span>{name}</span>
                <span className="taste-bar">
                  <span style={{ width: `${Math.max(3, share * 100)}%` }} />
                </span>
                <span className="taste-share">{Math.round(share * 100)}%</span>
              </div>
            ))}
          </div>
        ))}
        {history.length > 0 && (
          <div className="taste-card">
            <h3>When you listen</h3>
            <div className="hours">
              {['Morning', 'Afternoon', 'Evening', 'Night'].map((name, i) => (
                <div key={name} className={parts[i] === busiest ? 'most' : ''}>
                  <span className="hours-bar" style={{ '--size': parts[i] / busiest } as React.CSSProperties} />
                  {name}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      {history.length > 0 && (
        <button
          className="follow-outline-btn"
          onClick={() => {
            if (sure) {
              forgetHistory();
              showToast('Listening history cleared');
            }
            setSure(!sure);
          }}
          onBlur={() => setSure(false)}
        >
          {sure ? 'Clear it? This can\'t be undone' : 'Clear listening history'}
        </button>
      )}
    </section>
  );
};

/** A square copy, small enough to keep on the device */
async function shrink(file: File): Promise<string> {
  const picture = await createImageBitmap(file);
  const size = Math.min(640, picture.width, picture.height);
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d')!;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL('image/webp', 0.9);
}

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

/** You, on this device. The top lists come from what was really played here. */
export const ProfilePage: React.FC = () => {
  const { displayName, setDisplayName, library, ownPlaylists, history, likedIds, navigate, showToast, photo, setPhoto } = useApp();
  const [draft, setDraft] = useState<string | null>(null);
  const [allFollowed, setAllFollowed] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [tint, setTint] = useState('');
  useEffect(() => {
    let current = true;
    void (photo ? tintOf(photo) : Promise.resolve('')).then((color) => current && setTint(color));
    return () => {
      current = false;
    };
  }, [photo]);
  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      setPhoto(await shrink(chosen));
    } catch {
      showToast("That file isn't a picture TuneBox can open", 'problem');
    }
  };

  const { topSongs, topArtists } = useMemo(() => {
    const recent = history.filter((h) => h.last > Date.now() - MONTH_MS);
    const perArtist = new Map<string, number>();
    recent.forEach((h) => perArtist.set(h.artistId, (perArtist.get(h.artistId) ?? 0) + h.count));
    return {
      topSongs: [...recent].sort((a, b) => b.count - a.count || b.last - a.last).slice(0, 10).map((h) => h.id),
      topArtists: [...perArtist].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id]) => id),
    };
  }, [history]);
  const { items: songs, loading: songsLoading } = trackStore.useMany(topSongs);
  const played = trackStore.useMany(history.map((h) => h.id)).items;
  const minutes = Math.round(history.reduce((sum, h) => sum + (h.full * (played.find((t) => t.id === h.id)?.durationSec ?? 0)) / 60, 0));
  const { items: artists, loading: artistsLoading } = artistStore.useMany(topArtists);
  const followedIds = library.filter((e) => e.kind === 'artist').map((e) => e.id);
  const { items: followed, loading: followedLoading } = artistStore.useMany(followedIds);

  const commit = () => {
    const clean = draft?.trim();
    if (clean) {
      setDisplayName(clean);
      showToast(`You're now ${clean}`);
    }
    setDraft(null);
  };

  return (
    <div className="page">
      <section className="detail-hero me-hero" style={{ '--tint': tint || '#3a3a3a' } as React.CSSProperties}>
        <div className="me-photo">
          <button className="detail-cover" aria-label={photo ? 'Change your picture' : 'Add a picture'} onClick={() => file.current?.click()}>
            <Avatar />
            <span className="me-photo-change">
              <CameraIcon size={28} />
              {photo ? 'Change picture' : 'Add a picture'}
            </span>
          </button>
          {photo && (
            <button className="me-photo-remove" aria-label="Remove your picture" title="Remove picture" onClick={() => setPhoto('')}>
              <CloseIcon size={14} />
            </button>
          )}
          <input
            ref={file} type="file" accept="image/*" hidden
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              // So the same file can be chosen again
              e.target.value = '';
            }}
          />
        </div>
        <div className="detail-meta-col">
          <span className="detail-type">Profile</span>
          {draft === null ? (
            <h1 className="entity-h1 me-name">
              <span {...pressable(() => setDraft(displayName), 'Change your name')}>
                {displayName}
                <PencilIcon size={22} />
              </span>
            </h1>
          ) : (
            <input
              autoFocus
              className="title-input"
              aria-label="Your name"
              maxLength={30}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={(e) => e.target.select()}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit();
                if (e.key === 'Escape') setDraft(null);
              }}
            />
          )}
          <div className="detail-stats-row">
            <span>
              {ownPlaylists.length} {ownPlaylists.length === 1 ? 'playlist' : 'playlists'}
            </span>
            <span>{followedIds.length} following</span>
            <span>{likedIds.length} liked {likedIds.length === 1 ? 'song' : 'songs'}</span>
          </div>
        </div>
        <button className="follow-outline-btn me-settings" onClick={() => navigate({ page: 'preferences' })}>
          <SettingsGearIcon size={16} />
          Settings
        </button>
      </section>

      <div className="entity-body">
        {history.length > 0 && (
          <dl className="me-stats">
            {[
              [formatCount(minutes), minutes === 1 ? 'minute listened' : 'minutes listened'],
              [formatCount(history.length), history.length === 1 ? 'song played' : 'different songs'],
              [formatCount(new Set(history.map((h) => h.artistId)).size), new Set(history.map((h) => h.artistId)).size === 1 ? 'artist heard' : 'artists heard'],
              [formatCount(history.reduce((sum, h) => sum + h.full, 0)), 'times to the end'],
            ].map(([value, name]) => (
              <div key={name}>
                <dd>{value}</dd>
                <dt>{name}</dt>
              </div>
            ))}
          </dl>
        )}
        <YourTaste />
        {history.length === 0 && ownPlaylists.length === 0 && followedIds.length === 0 && (
          <Notice title="Nothing here yet" action="Find music" onAction={() => navigate({ page: 'home' })}>
            Play some songs and your favorites will show up here.
          </Notice>
        )}
        {songsLoading && songs.length === 0 && <RowSkeletons count={5} />}
        {artistsLoading && artists.length === 0 && <ShelfSkeleton title="Your top artists this month" />}
        {songs.length > 0 && (
          <section className="shelf-section">
            <h2 className="shelf-title" style={{ marginBottom: 12 }}>
              Your top songs this month
            </h2>
            <TrackList tracks={songs} from="top-songs" header={false} />
          </section>
        )}
        {artists.length > 0 && (
          <section className="shelf-section">
            <h2 className="shelf-title" style={{ marginBottom: 12 }}>
              Your top artists this month
            </h2>
            <Carousel label="Your top artists">{artists.map((a) => <ArtistCard key={a.id} artist={a} />)}</Carousel>
          </section>
        )}
        {ownPlaylists.length > 0 && (
          <section className="shelf-section">
            <h2 className="shelf-title" style={{ marginBottom: 12 }}>
              Your playlists
            </h2>
            <Carousel label="Your playlists">{ownPlaylists.map((pl) => <OwnPlaylistCard key={pl.id} playlist={pl} />)}</Carousel>
          </section>
        )}
        {followedLoading && followed.length === 0 && <ShelfSkeleton title="Following" />}
        {followed.length > 0 && (
          <section className="shelf-section">
            <div className="shelf-header">
              <h2 className="shelf-title">Following</h2>
              {followed.length > 8 && (
                <button className="shelf-show-all" onClick={() => setAllFollowed(!allFollowed)}>
                  {allFollowed ? 'Show less' : 'Show all'}
                </button>
              )}
            </div>
            {allFollowed ? (
              <div className="media-grid">{followed.map((a) => <ArtistCard key={a.id} artist={a} />)}</div>
            ) : (
              <Carousel label="Following">{followed.map((a) => <ArtistCard key={a.id} artist={a} />)}</Carousel>
            )}
          </section>
        )}
      </div>
      <Footer />
    </div>
  );
};
