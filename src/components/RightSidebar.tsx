import React, { useEffect, useRef, useState } from 'react';
import { PanelSkeleton } from './Feedback';
import { fit } from '../data/pictures';
import { useApp, type RightPanelMode } from '../context/AppContext';
import { biography, creditsFor } from '../data/about';
import { isCatalogId } from '../data/catalog';
import { hasLyrics } from '../data/lyrics';
import { artistStore } from '../data/entities';
import { music } from '../data/music';
import { guestsIn, nameKey } from '../data/names';
import { artistPhotos } from '../data/photos';
import { youtube } from '../data/youtube';
import { formatCount, formatDate, sourceName, type Track } from '../data/types';
import { SongThumb } from './Cover';
import { LyricsCard } from './Lyrics';
import { Marquee } from './Marquee';
import { VideoSlot } from './VideoStage';
import { SortableList } from './SortableList';
import { pressable } from '../hooks/pressable';
import { fetchQuery, useQuery } from '../hooks/useQuery';
import { useSettled } from '../hooks/useSettled';
import {
  CheckCircleFilledIcon,
  CloseIcon,
  CopyLinkIcon,
  MoreDotsIcon,
  OpenLinkIcon,
  PlusCircleOutlineIcon,
  TuneBoxMark,
} from './Icons';

export const RightSidebar: React.FC = () => {
  const { rightPanelMode: requested, currentTrack } = useApp();

  // While the panel slides shut it keeps showing what it had
  const lastMode = useRef<RightPanelMode>('now-playing');
  useEffect(() => {
    if (requested !== 'hidden') lastMode.current = requested;
  }, [requested]);
  const mode = requested === 'hidden' ? lastMode.current : requested;

  if (mode === 'queue') return <QueuePanel key="queue" />;
  return currentTrack ? <NowPlayingPanel key="now" track={currentTrack} /> : <EmptyPanel key="empty" />;
};

const PanelHeader: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => {
  const { setRightPanelMode } = useApp();
  return (
    <div className="right-panel-header">
      <span className="right-panel-title">{title}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        {children}
        <button className="lib-icon-btn" aria-label="Close panel" title="Close" onClick={() => setRightPanelMode('hidden')}>
          <CloseIcon size={16} />
        </button>
      </div>
    </div>
  );
};

const EmptyPanel: React.FC = () => {
  const { togglePlay } = useApp();
  return (
    <aside aria-label="Now playing" className="right-sidebar">
      <PanelHeader title="Now playing" />
      <div className="panel-empty">
        <TuneBoxMark size={84} />
        <h2>Pick a song</h2>
        <p>It will show up here while it plays.</p>
        <button className="btn-accent-pill" onClick={togglePlay}>
          Play what&apos;s trending
        </button>
      </div>
    </aside>
  );
};

const QueueRow: React.FC<{ track: Track; current?: boolean; removable?: boolean }> = ({ track, current = false, removable }) => {
  const { playTrack, togglePlay, openContextMenu, removeFromQueue } = useApp();
  const row = (
    <button
      className="library-row"
      onClick={() => (current ? togglePlay() : playTrack(track))}
      onContextMenu={(e) => openContextMenu(e, { kind: 'track', track })}
    >
      <SongThumb track={track} className="track-thumb" />
      <div className="library-row-meta">
        <div className={`library-row-title ${current ? 'playing' : ''}`}>{track.title}</div>
        <div className="library-row-sub">{track.artist}</div>
      </div>
    </button>
  );
  if (!removable) return row;
  return (
    <div className="queue-row">
      {row}
      <button className="queue-remove" aria-label={`Remove ${track.title} from the queue`} title="Remove" onClick={() => removeFromQueue(track.id)}>
        <CloseIcon size={14} />
      </button>
    </div>
  );
};

const QueuePanel: React.FC = () => {
  const { currentTrack, upNext, navigate, clearQueue, moveInQueue, settings } = useApp();
  return (
    <aside aria-label="Queue" className="right-sidebar">
      <PanelHeader title="Queue" />
      {currentTrack ? (
        <div className="np-body">
          {currentTrack.source === 'youtube' && (
            <VideoSlot place="panel" />
          )}
          <div>
            <div className="queue-label">Now playing</div>
            <QueueRow track={currentTrack} current />
          </div>
          <div>
            <div className="queue-label with-action">
              Next up
              {upNext.length > 0 && <button onClick={clearQueue}>Clear</button>}
            </div>
            {upNext.length === 0 && (
              <p className="queue-note">{settings.keepPlaying ? 'Nothing is waiting. When this song ends, similar ones will follow.' : 'This is the last song.'}</p>
            )}
            <SortableList tracks={upNext.slice(0, 60)} onMove={moveInQueue} scroller=".np-body" render={(track) => <QueueRow track={track} removable />} />
          </div>
        </div>
      ) : (
        <div className="panel-empty">
          <h2>Your queue is empty</h2>
          <p>Choose &ldquo;Add to queue&rdquo; from any song&apos;s menu.</p>
          <button className="btn-accent-pill" onClick={() => navigate({ page: 'search' })}>
            Find songs
          </button>
        </div>
      )}
    </aside>
  );
};

/** Follow someone who is only known by name. Their channel is looked up when the button is pressed. */
const FollowByName: React.FC<{ name: string }> = ({ name }) => {
  const { library, toggleFollowArtist, showToast } = useApp();
  const [busy, setBusy] = useState(false);
  const followed = artistStore.useMany(library.filter((e) => e.kind === 'artist').map((e) => e.id)).items.find((a) => nameKey(a.name) === nameKey(name));
  const press = async () => {
    if (followed) {
      toggleFollowArtist(followed);
      return;
    }
    setBusy(true);
    const artist = await fetchQuery(`yt-artist:${name.toLowerCase()}`, () => youtube.findArtist(name)).catch(() => null);
    setBusy(false);
    if (artist) toggleFollowArtist(artist);
    else showToast(`Can't find ${name}'s page`, 'problem');
  };
  return (
    <button className="follow-outline-btn" disabled={busy} onClick={() => void press()}>
      {followed ? 'Following' : 'Follow'}
    </button>
  );
};

/** Who made the song: the artists at once, writers and producers when they are found */
const Credits: React.FC<{ track: Track; facts: string[][] }> = ({ track, facts }) => {
  const [open, setOpen] = useState(false);
  // Not for songs that are only being skipped past
  const settled = useSettled(track.id, 1500);
  const found = useQuery(settled === track.id ? `credits:${track.id}` : null, () => creditsFor(track));
  const more = found.data ?? [];

  const people = new Map<string, { name: string; roles: string[] }>();
  const add = (name: string, roles: string[]) => {
    const key = nameKey(name);
    const known = people.get(key);
    people.set(key, { name: known?.name ?? name, roles: [...new Set([...(known?.roles ?? []), ...roles])] });
  };
  track.artist.split(/\s*(?:,|&|\bfeaturing\b)\s*/i).filter(Boolean).forEach((name) => add(name, ['Main artist']));
  guestsIn(track.title).forEach((name) => add(name, ['Featured artist']));
  more.forEach(({ name, roles }) => add(name, roles));
  const all = [...people.values()];

  return (
    <div className="np-info-card">
      <div className="np-info-card-body">
        <div className="np-card-head">
          <span>Credits</span>
          <button onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? 'Show less' : 'Show all'}
          </button>
        </div>
        <ul className="np-credits">
          {(open ? all : all.slice(0, 3)).map(({ name, roles }) => (
            <li key={name}>
              <div>
                <strong>{name}</strong>
                <span>{roles.join(', ')}</span>
              </div>
              {roles.some((role) => /artist/.test(role)) && <FollowByName name={name} />}
            </li>
          ))}
          {all.length < 3 && !found.data && !found.failed && (
            <li className="credit-bone" aria-hidden="true">
              <div className="bone line" />
              <div className="bone line short" />
            </li>
          )}
        </ul>
        {open && (
          <dl className="np-facts">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            <div>
              <dt>Source</dt>
              <dd>
                <a href={track.link} target="_blank" rel="noreferrer">
                  {isCatalogId(track.id) ? 'Apple Music' : sourceName(track.source)} <OpenLinkIcon size={13} />
                </a>
              </dd>
            </div>
          </dl>
        )}
      </div>
    </div>
  );
};

const NowPlayingPanel: React.FC<{ track: Track }> = ({ track }) => {
  const {
    isPlaying,
    settings,
    upNext,
    navigate,
    isLiked,
    toggleLikeTrack,
    inLibrary,
    toggleFollowArtist,
    openContextMenu,
    copyLink,
    setRightPanelMode,
  } = useApp();
  const person = useQuery(track.artistId ? `artist:${track.artistId}` : null, () => music.artist(track.artistId));
  const artist = person.data;
  const bio = useQuery(artist && artist.source === 'youtube' ? `bio:${artist.name.toLowerCase()}` : null, () => biography(artist!.name));
  const photos = useQuery(artist && artist.source === 'youtube' ? `photos:${artist.id}` : null, () => artistPhotos(artist!)).data;
  const liked = isLiked(track.id);
  const next = upNext[0];
  const openTrack = () => navigate({ page: 'track', id: track.id });
  const openArtist = () => navigate({ page: 'artist', id: track.artistId });
  const facts = [
    ['Genre', track.genre],
    ['Released', formatDate(track.released)],
    [track.source === 'youtube' ? 'Views' : 'Plays', track.plays > 0 ? formatCount(track.plays) : ''],
  ].filter(([, value]) => value);

  return (
    <aside aria-label="Now playing" className="right-sidebar">
      <PanelHeader title={track.album || 'Now playing'}>
        <button
          className="lib-icon-btn"
          aria-label="More options"
          onClick={(e) => openContextMenu(e, { kind: 'track', track })}
        >
          <MoreDotsIcon size={20} />
        </button>
      </PanelHeader>

      <div className="np-body">
        {track.source === 'youtube' ? (
          <VideoSlot place="panel" />
        ) : (
        <div className="np-cover-wrap" key={`cover-${track.id}`}>
          <img referrerPolicy="no-referrer"
            src={fit(track.artUrl, 440)}
            alt={`Open ${track.title}`}
            className={`np-cover ${isPlaying ? 'playing' : ''} ${settings.showCanvas ? 'canvas' : ''}`}
            {...pressable(openTrack)}
          />
        </div>
        )}

        <div className="np-track-row" key={`meta-${track.id}`}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="np-track-title" {...pressable(openTrack)}>
              <Marquee>{track.title}</Marquee>
            </div>
            <div className="np-track-artist" {...pressable(openArtist)}>
              {track.artist}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              className="action-icon-btn"
              title="Copy link"
              aria-label="Copy link"
              onClick={() => copyLink({ page: 'track', id: track.id }, `"${track.title}"`)}
            >
              <CopyLinkIcon size={18} />
            </button>
            <button
              className="action-icon-btn"
              aria-label={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
              title={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
              onClick={() => toggleLikeTrack(track)}
            >
              {liked ? <CheckCircleFilledIcon size={22} /> : <PlusCircleOutlineIcon size={22} />}
            </button>
          </div>
        </div>

        {hasLyrics && <LyricsCard key={`lyrics-${track.id}`} track={track} />}

        {track.artistId && artist === undefined && !person.failed && <PanelSkeleton kind="artist" />}
        {artist && (
          <div className="np-info-card np-about" key={`artist-${artist.id}`}>
            <div className="np-artist-banner" {...pressable(openArtist, `Open ${artist.name}`)}>
              <img referrerPolicy="no-referrer" decoding="async" src={fit((photos?.portrait ?? photos?.wide)?.src || artist.imageUrl, 440)} alt="" className="np-artist-banner-img" key={photos?.portrait?.src ?? artist.imageUrl} />
              <span>About the artist</span>
            </div>
            <div className="np-info-card-body">
              <div className="np-artist-row">
                <div style={{ minWidth: 0 }}>
                  <div className="np-artist-name" {...pressable(openArtist)}>
                    {artist.name}
                  </div>
                  <div className="np-muted">
                    {artist.followers > 0 ? `${formatCount(artist.followers)} ${artist.source === 'youtube' ? 'subscribers' : 'followers'}` : 'Artist'}
                  </div>
                </div>
                <button className="follow-outline-btn" onClick={() => toggleFollowArtist(artist)}>
                  {inLibrary('artist', artist.id) ? 'Following' : 'Follow'}
                </button>
              </div>
              {(bio.data?.text || artist.bio) && <p className="np-bio">{bio.data?.text || artist.bio}</p>}
            </div>
          </div>
        )}

        <Credits track={track} facts={facts} />

        {next && (
          <div className="np-info-card">
            <div className="np-info-card-body">
              <div className="np-card-head">
                <span>Next in queue</span>
                <button onClick={() => setRightPanelMode('queue')}>Open queue</button>
              </div>
              <QueueRow track={next} />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
