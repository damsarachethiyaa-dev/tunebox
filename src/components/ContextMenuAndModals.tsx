import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PlayButton } from './PlayPause';
import { isCatalogId } from '../data/catalog';
import { SongThumb } from './Cover';
import { useApp } from '../context/AppContext';
import { useProgress } from '../audio/progress';
import { usePresence } from '../hooks/usePresence';
import { useEscape } from '../hooks/useEscape';
import { pressable } from '../hooks/pressable';
import { music } from '../data/music';
import { formatCount, formatDate, formatTime, sourceName } from '../data/types';
import {
  ChevronRightIcon,
  CloseIcon,
  NextIcon,
  PrevIcon,
  TuneBoxMark,
} from './Icons';

interface MenuItem {
  label: string;
  /** Letter that triggers it while the menu is open */
  shortcut?: string;
  run?: () => void;
  submenu?: MenuItem[];
  /** Draws a line above the item */
  divider?: boolean;
}

const EDGE = 8;

export const ContextMenuOverlay: React.FC = () => {
  const app = useApp();
  const { contextMenu, closeContextMenu, settings } = app;
  const menuRef = useRef<HTMLDivElement>(null);
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [place, setPlace] = useState({ left: 0, top: 0, flip: false });

  const items = contextMenu ? buildItems(app) : [];
  const latest = useRef(items);
  latest.current = items;

  const run = (item: MenuItem) => {
    if (item.submenu) {
      setSubmenuOpen((open) => !open);
      return;
    }
    closeContextMenu();
    item.run?.();
  };

  // Measure the real menu so it always fits in the window
  useLayoutEffect(() => {
    setSubmenuOpen(false);
    const menu = menuRef.current;
    if (!contextMenu || !menu) return;
    const { offsetWidth: w, offsetHeight: h } = menu;
    const left = Math.max(EDGE, Math.min(contextMenu.x, window.innerWidth - w - EDGE));
    const top = Math.max(EDGE, Math.min(contextMenu.y, window.innerHeight - h - EDGE));
    setPlace({ left, top, flip: left + w * 2 > window.innerWidth });
    menu.focus({ preventScroll: true });
  }, [contextMenu]);

  useEffect(() => {
    if (!contextMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeContextMenu();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const buttons = Array.from(menuRef.current?.querySelectorAll('button') ?? []);
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const next = at < 0 ? (step === 1 ? 0 : buttons.length - 1) : at + step;
        buttons[(next + buttons.length) % buttons.length]?.focus();
        return;
      }
      if (!settings.enableContextShortcuts || e.ctrlKey || e.metaKey || e.altKey) return;
      const match = latest.current.find((item) => item.shortcut?.toLowerCase() === e.key.toLowerCase());
      if (!match) return;
      e.preventDefault();
      if (match.submenu) {
        setSubmenuOpen(true);
      } else {
        closeContextMenu();
        match.run?.();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', closeContextMenu);
    window.addEventListener('resize', closeContextMenu);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', closeContextMenu);
      window.removeEventListener('resize', closeContextMenu);
    };
  }, [contextMenu, closeContextMenu, settings.enableContextShortcuts]);

  if (!contextMenu || items.length === 0) return null;

  return (
    <div
      ref={menuRef}
      key={`${contextMenu.kind}-${contextMenu.x}-${contextMenu.y}`}
      className="ctx-menu"
      style={{ left: place.left, top: place.top }}
      role="menu"
      tabIndex={-1}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item) => (
        <React.Fragment key={item.label}>
          {item.divider && <div className="ctx-divider" />}
          <div
            className="ctx-item-wrap"
            onMouseEnter={() => setSubmenuOpen(Boolean(item.submenu))}
          >
            <button
              className="ctx-item"
              role="menuitem"
              aria-haspopup={item.submenu ? 'menu' : undefined}
              aria-expanded={item.submenu ? submenuOpen : undefined}
              onClick={() => run(item)}
            >
              <span>{item.label}</span>
              <span className="ctx-item-end">
                {item.shortcut && settings.enableContextShortcuts && (
                  <span className="ctx-shortcut">{item.shortcut}</span>
                )}
                {item.submenu && <ChevronRightIcon size={12} />}
              </span>
            </button>
            {item.submenu && submenuOpen && (
              <div className={`ctx-submenu ${place.flip ? 'flip' : ''}`} role="menu">
                {item.submenu.map((sub, i) => (
                  <React.Fragment key={`${sub.label}-${i}`}>
                    {sub.divider && <div className="ctx-divider" />}
                    <button className="ctx-item" role="menuitem" onClick={() => run(sub)}>
                      <span className="ctx-label">{sub.label}</span>
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>
        </React.Fragment>
      ))}
    </div>
  );
};

function buildItems(app: ReturnType<typeof useApp>): MenuItem[] {
  const target = app.contextMenu!;
  const visit = (link: string) => () => window.open(link, '_blank', 'noopener');

  if (target.kind === 'track') {
    const { track, playlistId } = target;
    return [
      {
        label: 'Add to playlist',
        shortcut: 'P',
        submenu: [
          { label: 'New playlist', run: () => app.createPlaylist(track) },
          ...app.ownPlaylists.slice(0, 10).map((pl, i) => ({
            label: pl.title,
            divider: i === 0,
            run: () => app.addTrackToPlaylist(track, pl.id),
          })),
        ],
      },
      ...(playlistId
        ? [{ label: 'Remove from this playlist', run: () => app.removeTrackFromPlaylist(track, playlistId) }]
        : []),
      {
        label: app.isLiked(track.id) ? 'Remove from Liked Songs' : 'Add to Liked Songs',
        shortcut: 'L',
        run: () => app.toggleLikeTrack(track),
      },
      { label: 'Play next', shortcut: 'P', run: () => app.addToQueue(track, true) },
      { label: 'Add to queue', shortcut: 'Q', run: () => app.addToQueue(track) },
      { label: 'Play similar songs', shortcut: 'R', divider: true, run: () => app.startSongRadio(track) },
      { label: 'Not for me', shortcut: 'N', run: () => app.hideTrack(track) },
      { label: 'Go to song', shortcut: 'G', divider: true, run: () => app.navigate({ page: 'track', id: track.id }) },
      { label: 'Go to artist', shortcut: 'A', run: () => app.navigate({ page: 'artist', id: track.artistId }) },
      { label: 'Song details', shortcut: 'D', run: () => app.setDetailsTrack(track) },
      {
        label: 'Copy link',
        shortcut: 'S',
        divider: true,
        run: () => app.copyLink({ page: 'track', id: track.id }, `"${track.title}"`),
      },
      { label: `Open on ${sourceName(track.source)}`, run: visit(track.link) },
    ];
  }

  if (target.kind === 'artist') {
    const { artist } = target;
    return [
      {
        label: app.inLibrary('artist', artist.id) ? 'Unfollow' : 'Follow',
        shortcut: 'F',
        run: () => app.toggleFollowArtist(artist),
      },
      {
        label: 'Play their songs',
        run: () => app.togglePlayFrom(`artist:${artist.id}`, () => music.artistTracks(artist.id)),
      },
      { label: "Don't suggest this artist", shortcut: 'N', run: () => app.hideArtist(artist) },
      {
        label: 'Copy link',
        shortcut: 'S',
        divider: true,
        run: () => app.copyLink({ page: 'artist', id: artist.id }, artist.name),
      },
      { label: `Open on ${sourceName(artist.source)}`, run: visit(artist.link) },
    ];
  }

  if (target.kind === 'collection') {
    const { collection } = target;
    return [
      {
        label: app.inLibrary(collection.kind, collection.id) ? 'Remove from Your Library' : 'Add to Your Library',
        shortcut: 'L',
        run: () => app.toggleSaveCollection(collection),
      },
      { label: 'Go to artist', shortcut: 'A', run: () => app.navigate({ page: 'artist', id: collection.creatorId }) },
      {
        label: 'Copy link',
        shortcut: 'S',
        divider: true,
        run: () => app.copyLink({ page: collection.kind, id: collection.id }, `"${collection.title}"`),
      },
      { label: `Open on ${isCatalogId(collection.id) ? 'Apple Music' : 'Audius'}`, run: visit(collection.link) },
    ];
  }

  return [{ label: 'Delete playlist', run: () => app.deletePlaylist(target.playlist.id) }];
}

/** Everything the artist told Audius about a song */
export const DetailsModal: React.FC = () => {
  const { detailsTrack, setDetailsTrack, navigate } = useApp();
  const { shown: track, closing } = usePresence(detailsTrack, 180);
  const close = () => setDetailsTrack(null);
  useEscape(Boolean(detailsTrack), close);
  if (!track) return null;

  const facts: [string, string][] = [
    ['Released', formatDate(track.released)],
    ['Genre', track.genre],
    ['Mood', track.mood],
    ['Tempo and key', [track.bpm ? `${Math.round(track.bpm)} BPM` : '', track.musicalKey].filter(Boolean).join(', ')],
    [`${track.source === 'youtube' ? 'Views' : 'Plays'} on ${sourceName(track.source)}`, track.plays > 0 ? formatCount(track.plays) : ''],
    ['Copyright', track.copyright || track.artist],
    ['License', track.license || 'Audius Open Music License'],
  ];

  return (
    <div className={`modal-backdrop ${closing ? 'closing' : ''}`} onClick={close}>
      <div className="credits-modal" role="dialog" aria-label="Song details" onClick={(e) => e.stopPropagation()}>
        <div className="credits-modal-header">
          <h2>Song details</h2>
          <button autoFocus className="lib-icon-btn" aria-label="Close" onClick={close}>
            <CloseIcon size={16} />
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <SongThumb track={track} className="credits-cover" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{track.title}</div>
            <div
              className="credits-val link"
              {...pressable(() => {
                close();
                navigate({ page: 'artist', id: track.artistId });
              })}
            >
              {track.artist}
            </div>
          </div>
        </div>
        {facts.filter(([, value]) => value).map(([name, value]) => (
          <div key={name} className="credits-row">
            <div className="credits-role">{name}</div>
            <div className="credits-val">{value}</div>
          </div>
        ))}
        <a className="modal-link" href={track.link} target="_blank" rel="noreferrer">
          See this song on {sourceName(track.source)}
        </a>
      </div>
    </div>
  );
};

export const FloatingMiniplayer: React.FC = () => {
  const { showMiniplayer, setShowMiniplayer, currentTrack, isPlaying, isLoadingSong, togglePlay, nextTrack, prevTrack, navigate } =
    useApp();
  const seconds = useProgress();
  const mini = usePresence(showMiniplayer, 200);
  // YouTube's video already floats by itself, and may not be covered or shown twice
  if (!mini.shown || !currentTrack || currentTrack.source === 'youtube') return null;

  return (
    <div className={`miniplayer-pip ${mini.closing ? 'closing' : ''}`} role="dialog" aria-label="Miniplayer">
      <div className="miniplayer-art-wrap">
        <img referrerPolicy="no-referrer" src={currentTrack.coverUrl} alt="" className="miniplayer-art" />
        <div className="miniplayer-overlay-ctrls">
          <button className="miniplayer-btn" aria-label="Previous" onClick={prevTrack}>
            <PrevIcon size={18} />
          </button>
          <PlayButton className="miniplayer-play" playing={isPlaying} loading={isLoadingSong} size={22} onClick={togglePlay} />
          <button className="miniplayer-btn" aria-label="Next" onClick={nextTrack}>
            <NextIcon size={18} />
          </button>
        </div>
        <div className="miniplayer-top-bar">
          <TuneBoxMark size={20} />
          <button className="miniplayer-close" aria-label="Close miniplayer" onClick={() => setShowMiniplayer(false)}>
            <CloseIcon size={14} />
          </button>
        </div>
      </div>

      <div className="miniplayer-progress">
        <div style={{ width: `${Math.min(100, (seconds / currentTrack.durationSec) * 100)}%` }} />
      </div>

      <div className="miniplayer-footer">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="miniplayer-title" {...pressable(() => navigate({ page: 'track', id: currentTrack.id }))}>
            {currentTrack.title}
          </div>
          <div className="miniplayer-artist" {...pressable(() => navigate({ page: 'artist', id: currentTrack.artistId }))}>
            {currentTrack.artist}
          </div>
        </div>
        <span className="miniplayer-time">{formatTime(seconds)}</span>
      </div>
    </div>
  );
};
