import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp, type LibrarySortMode, type LibraryViewMode } from '../context/AppContext';
import { audius, onlySongs } from '../data/audius';
import { artistStore, collectionStore } from '../data/entities';
import { nameKey } from '../data/names';
import type { Artist, Collection } from '../data/types';
import { hasYouTube, youtube } from '../data/youtube';
import { useEscape } from '../hooks/useEscape';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useQuery } from '../hooks/useQuery';
import { ArtistPic, Pic } from './Pic';
import { PlaylistCover } from './PlaylistCover';
import {
  CheckIcon,
  CollapseSidebarIcon,
  CompactGridIcon,
  CompactListIcon,
  ExpandArrowsIcon,
  GridIcon,
  HeartFilledIcon,
  LibraryBooksIcon,
  ListMenuIcon,
  PlusIcon,
  SearchIcon,
} from './Icons';

type Kind = 'playlist' | 'artist' | 'album';

interface Item {
  key: string;
  kind: Kind;
  title: string;
  subtitle: string;
  imageUrl: string;
  artist?: Artist;
  /** The songs of a playlist made here, for its cover */
  trackIds?: string[];
  creator: string;
  addedAt: number;
  active: boolean;
  playing: boolean;
  open: () => void;
  menu?: (e: React.MouseEvent) => void;
  liked?: boolean;
}

const CHIPS: [Kind, string][] = [
  ['playlist', 'Playlists'],
  ['artist', 'Artists'],
  ['album', 'Albums'],
];
const SORTS: LibrarySortMode[] = ['Recently added', 'Alphabetical', 'Creator'];
const VIEWS: [LibraryViewMode, string, React.FC<{ size?: number }>][] = [
  ['compact-list', 'Compact list', CompactListIcon],
  ['default-list', 'List', ListMenuIcon],
  ['compact-grid', 'Small covers', CompactGridIcon],
  ['default-grid', 'Large covers', GridIcon],
];

/** Turns artists, playlists and albums into rows */
function useItemMakers() {
  const { route, navigate, isPlayingFrom, openContextMenu } = useApp();
  const at = (page: string, id?: string) => route.page === page && (id === undefined || ('id' in route && route.id === id));
  const fromArtist = (artist: Artist, addedAt = 0): Item => ({
    key: `artist:${artist.id}`,
    kind: 'artist',
    title: artist.name,
    subtitle: 'Artist',
    imageUrl: artist.imageUrl,
    artist,
    creator: artist.name,
    addedAt,
    active: at('artist', artist.id),
    playing: isPlayingFrom(`artist:${artist.id}`),
    open: () => navigate({ page: 'artist', id: artist.id }),
    menu: (e) => openContextMenu(e, { kind: 'artist', artist }),
  });
  const fromCollection = (c: Collection, addedAt = 0): Item => ({
    key: `${c.kind}:${c.id}`,
    kind: c.kind,
    title: c.title,
    subtitle: `${c.kind === 'album' ? 'Album' : 'Playlist'} by ${c.creator}`,
    imageUrl: c.thumbUrl,
    creator: c.creator,
    addedAt,
    active: at(c.kind, c.id),
    playing: isPlayingFrom(`${c.kind}:${c.id}`),
    open: () => navigate({ page: c.kind, id: c.id }),
    menu: (e) => openContextMenu(e, { kind: 'collection', collection: c }),
  });
  return { at, fromArtist, fromCollection };
}

const SUGGESTED_ARTISTS = 8;
const SUGGESTED_PLAYLISTS = 6;
const unique = (ids: string[]) => [...new Set(ids)].filter(Boolean);

/** Keeps the strip of covers full: artists played lately, then trending artists and playlists */
function useSuggestions(on: boolean, library: Item[]): { suggestions: Item[]; waiting: boolean } {
  const { history, region } = useApp();
  const { fromArtist, fromCollection } = useItemMakers();
  // Same keys as the home page, so nothing is fetched twice
  const here = useQuery(on && hasYouTube ? `yt-trending:${region}` : null, () => youtube.trending(region));
  const rising = useQuery(on && (!hasYouTube || here.failed) ? 'rising' : null, async () => onlySongs(await audius.rising(40)));
  const playlists = useQuery(on ? 'trending-playlists' : null, () => audius.trendingCollections('playlist', 30));

  const played = unique(history.map((h) => h.artistId)).slice(0, SUGGESTED_ARTISTS);
  const trending = unique((here.data ?? rising.data ?? []).map((t) => t.artistId)).slice(0, SUGGESTED_ARTISTS);
  const artists = artistStore.useMany(on ? unique([...played, ...trending]) : []).items;

  if (!on) return { suggestions: [], waiting: false };
  const isDone = (q: { data: unknown; failed: boolean }) => q.data !== undefined || q.failed;
  const waiting = !isDone(playlists) || !(hasYouTube && !here.failed ? isDone(here) : isDone(rising));
  // By name, as an artist's second channel would only look like a repeat
  const have = new Set(library.map((item) => nameKey(item.title) || item.key));
  const suggestions = [
    ...artists.map((a) => fromArtist(a)),
    ...(playlists.data ?? []).slice(0, SUGGESTED_PLAYLISTS).map((c) => fromCollection(c)),
  ].filter((item) => {
    const key = nameKey(item.title) || item.key;
    if (have.has(key)) return false;
    have.add(key);
    return true;
  });
  return { suggestions, waiting };
}

function useLibraryItems(): Item[] {
  const { navigate, library, ownPlaylists, likedIds, displayName, isPlayingFrom, openContextMenu } = useApp();
  const { at, fromArtist, fromCollection } = useItemMakers();
  const idsOf = (kinds: string[]) => library.filter((e) => kinds.includes(e.kind)).map((e) => e.id);
  const artists = artistStore.useMany(idsOf(['artist'])).items;
  const collections = collectionStore.useMany(idsOf(['playlist', 'album'])).items;

  const count = (n: number) => `${n} ${n === 1 ? 'song' : 'songs'}`;

  const saved = library.flatMap((entry): Item[] => {
    if (entry.kind === 'artist') {
      const artist = artists.find((a) => a.id === entry.id);
      return artist ? [fromArtist(artist, entry.addedAt)] : [];
    }
    const c = collections.find((x) => x.id === entry.id);
    return c ? [fromCollection(c, entry.addedAt)] : [];
  });

  const own = ownPlaylists.map(
    (pl): Item => ({
      key: `playlist:${pl.id}`,
      kind: 'playlist',
      title: pl.title,
      subtitle: count(pl.trackIds.length),
      imageUrl: '',
      trackIds: pl.trackIds,
      creator: displayName,
      // The time it was made is part of its ID
      addedAt: Number(pl.id.replace('my-', '')) || 0,
      active: at('playlist', pl.id),
      playing: isPlayingFrom(`playlist:${pl.id}`),
      open: () => navigate({ page: 'playlist', id: pl.id }),
      menu: (e) => openContextMenu(e, { kind: 'own-playlist', playlist: pl }),
    })
  );

  const liked: Item = {
    key: 'liked',
    kind: 'playlist',
    title: 'Liked Songs',
    subtitle: count(likedIds.length),
    imageUrl: '',
    creator: displayName,
    addedAt: 0,
    active: at('liked'),
    playing: isPlayingFrom('liked'),
    open: () => navigate({ page: 'liked' }),
    liked: true,
  };
  return [liked, ...own, ...saved];
}

export const LeftSidebar: React.FC = () => {
  const {
    librarySort,
    setLibrarySort,
    libraryView,
    setLibraryView,
    sidebarMode,
    setSidebarMode,
    createPlaylist,
    mobileLibraryOpen,
    setMobileLibraryOpen,
    navigate,
  } = useApp();
  const items = useLibraryItems();
  /** The name beside the cover under the pointer; it glides from one to the next */
  const [label, setLabel] = useState<{ text: string; top: number; left: number } | null>(null);

  const [filter, setFilter] = useState<Kind | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  // Narrower windows show a strip of covers; its button slides the full library over the page
  const isTight = useMediaQuery('(max-width: 1023px)');
  const isCollapsed = isTight ? !mobileLibraryOpen : sidebarMode === 'collapsed';
  const isPhone = useMediaQuery('(max-width: 640px)');
  const { suggestions, waiting } = useSuggestions(isCollapsed && !isPhone, items);
  const isExpanded = !isTight && sidebarMode === 'expanded';
  const setOpen = (open: boolean) =>
    isTight ? setMobileLibraryOpen(open) : setSidebarMode(open ? 'default' : 'collapsed');

  useEffect(() => {
    if (!sortOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!sortRef.current?.contains(e.target as Node)) setSortOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [sortOpen]);
  useEscape(sortOpen, () => setSortOpen(false));
  useEscape(isTight && mobileLibraryOpen && !sortOpen, () => setMobileLibraryOpen(false));

  const shown = useMemo(() => {
    const q = isCollapsed ? '' : query.trim().toLowerCase();
    return items
      .filter((item) => isCollapsed || !filter || item.kind === filter)
      .filter((item) => !q || `${item.title} ${item.subtitle}`.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.liked || b.liked) return a.liked ? -1 : 1;
        if (librarySort === 'Alphabetical') return a.title.localeCompare(b.title);
        if (librarySort === 'Creator') return a.creator.localeCompare(b.creator);
        return b.addedAt - a.addedAt;
      });
  }, [items, filter, query, librarySort, isCollapsed]);

  // One kind of thing needs no filter
  const kinds = CHIPS.filter(([kind]) => items.some((item) => item.kind === kind));
  const isGrid = !isCollapsed && libraryView.endsWith('grid');
  const isText = !isCollapsed && libraryView === 'compact-list';
  const ViewIcon = VIEWS.find(([id]) => id === libraryView)?.[2] ?? ListMenuIcon;
  const thumb = (item: Item, size: number) =>
    item.liked ? (
      <div className="liked-songs-tile">
        <HeartFilledIcon size={size} />
      </div>
    ) : item.trackIds ? (
      <PlaylistCover trackIds={item.trackIds} width={isGrid ? 160 : 56} className="library-thumb-img" />
    ) : item.artist ? (
      <ArtistPic artist={item.artist} width={isGrid ? 160 : 56} className="library-thumb-img" />
    ) : (
      <Pic src={item.imageUrl} width={isGrid ? 160 : 56} className="library-thumb-img" />
    );

  const row = (item: Item) => (
    <button
      key={item.key}
      className={`library-row ${isText ? 'compact-only' : ''} ${item.active ? 'active' : ''} ${isCollapsed && item.playing ? 'is-playing' : ''}`}
      aria-label={isCollapsed ? item.title : undefined}
      onClick={item.open}
      onContextMenu={item.menu}
    >
      {!isText && (
        <div className="library-thumb-wrap">{thumb(item, 22)}</div>
      )}
      {!isCollapsed && (
        <div className="library-row-meta">
          <div className={`library-row-title ${item.playing ? 'playing' : ''}`}>{item.title}</div>
          {!isText && <div className="library-row-sub">{item.subtitle}</div>}
        </div>
      )}
    </button>
  );

  const pointAt = (e: React.PointerEvent) => {
    if (!isCollapsed || e.pointerType !== 'mouse') return;
    const button = (e.target as Element).closest('button');
    if (!button) return;
    const { top, height, right } = button.getBoundingClientRect();
    setLabel({ text: button.getAttribute('aria-label') ?? '', top: top + height / 2, left: right });
  };

  return (
    <aside
      onPointerOver={pointAt}
      onPointerLeave={() => setLabel(null)}
      onWheel={() => setLabel(null)}
      onClick={() => setLabel(null)}
      aria-label="Your Library"
      className={`left-sidebar ${isCollapsed ? 'collapsed' : ''} ${isExpanded ? 'expanded' : ''} ${mobileLibraryOpen ? 'open' : ''}`}
    >
      <div className="library-header">
        <button
          className="library-title-btn"
          aria-label={isCollapsed ? 'Open Your Library' : 'Close Your Library'}
          title={isCollapsed ? undefined : 'Close Your Library'}
          onClick={() => setOpen(isCollapsed)}
        >
          {isCollapsed ? <LibraryBooksIcon size={24} /> : <CollapseSidebarIcon size={20} />}
          {!isCollapsed && <span className="library-title-text">Your Library</span>}
        </button>
        <div className="library-header-actions">
          <button
            className={`create-pill-btn ${isCollapsed ? 'icon-only' : ''}`}
            aria-label="New playlist"
            title={isCollapsed ? undefined : 'New playlist'}
            onClick={() => createPlaylist()}
          >
            <PlusIcon size={15} />
            {!isCollapsed && <span>Playlist</span>}
          </button>
          {!isCollapsed && !isTight && (
            <button
              className="lib-icon-btn"
              aria-label={isExpanded ? 'Make library smaller' : 'Make library bigger'}
              title={isExpanded ? 'Smaller' : 'Bigger'}
              onClick={() => setSidebarMode(isExpanded ? 'default' : 'expanded')}
            >
              <ExpandArrowsIcon size={16} />
            </button>
          )}
        </div>
      </div>

      {!isCollapsed && (
        <>
          {kinds.length > 1 && (
          <div className="library-chips-row">
            {kinds.map(([kind, label]) => (
              <button
                key={kind}
                className={`pill-chip ${filter === kind ? 'active' : ''}`}
                aria-pressed={filter === kind}
                onClick={() => setFilter(filter === kind ? null : kind)}
              >
                {label}
              </button>
            ))}
          </div>
          )}

          <div className="library-toolbar" ref={sortRef} style={{ position: 'relative' }}>
            <div className={`lib-search-box ${searchOpen ? 'open' : ''}`}>
              <button
                className="lib-icon-btn"
                style={{ width: 28, height: 28 }}
                aria-label="Search in Your Library"
                aria-expanded={searchOpen}
                onClick={() => {
                  setSearchOpen(!searchOpen);
                  setQuery('');
                }}
              >
                <SearchIcon size={16} />
              </button>
              {searchOpen && (
                <input
                  className="lib-search-input"
                  autoFocus
                  placeholder="Search in Your Library"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              )}
            </div>
            <button
              className="recents-btn"
              title="Sort and view"
              aria-haspopup="menu"
              aria-expanded={sortOpen}
              onClick={() => setSortOpen(!sortOpen)}
            >
              <span>{librarySort}</span>
              <ViewIcon size={16} />
            </button>

            {sortOpen && (
              <div className="lib-sort-popover" role="menu">
                <div className="lib-sort-label">Sort by</div>
                {SORTS.map((sort) => (
                  <button
                    key={sort}
                    role="menuitemradio"
                    aria-checked={librarySort === sort}
                    className={`lib-sort-item ${librarySort === sort ? 'active' : ''}`}
                    onClick={() => {
                      setLibrarySort(sort);
                      setSortOpen(false);
                    }}
                  >
                    <span>{sort}</span>
                    {librarySort === sort && <CheckIcon size={14} />}
                  </button>
                ))}
                <div className="ctx-divider" />
                <div className="lib-sort-label">View as</div>
                <div className="lib-view-bar">
                  {VIEWS.map(([id, label, ViewGlyph]) => (
                    <button
                      key={id}
                      className={`lib-view-btn ${libraryView === id ? 'active' : ''}`}
                      aria-label={label}
                      title={label}
                      onClick={() => {
                        setLibraryView(id);
                        setSortOpen(false);
                      }}
                    >
                      <ViewGlyph size={16} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      <div className={`library-list ${isGrid ? (libraryView === 'compact-grid' ? 'lib-grid-compact' : 'lib-grid-default') : ''}`}>
        {shown.length === 0 && (
          <p className="library-empty">{query ? `Nothing matches “${query}”` : 'Nothing here yet'}</p>
        )}
        {shown.map((item) =>
          isGrid ? (
            <button
              key={item.key}
              className={`lib-grid-card ${item.active ? 'active' : ''}`}
              title={item.title}
              onClick={item.open}
              onContextMenu={item.menu}
            >
              <div className="lib-grid-thumb">{thumb(item, libraryView === 'compact-grid' ? 22 : 34)}</div>
              {libraryView === 'default-grid' && (
                <div className="lib-grid-text">
                  <div className={`library-row-title ${item.playing ? 'playing' : ''}`}>{item.title}</div>
                  <div className="library-row-sub">{item.subtitle}</div>
                </div>
              )}
            </button>
          ) : (
            row(item)
          )
        )}
        {waiting && suggestions.length === 0 && (
          <div className="library-suggestions" role="status" aria-label="Loading">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="strip-bone bone" />
            ))}
          </div>
        )}
        {suggestions.length > 0 && (
          <div className="library-suggestions" role="group" aria-label="Suggested for you">
            {suggestions.map(row)}
          </div>
        )}
        {!isCollapsed && items.length === 1 && (
          <div className="library-hint">
            <p>Follow artists and save playlists to fill your library.</p>
            <button className="follow-outline-btn" onClick={() => navigate({ page: 'section', id: 'artists' })}>
              Find artists
            </button>
          </div>
        )}
      </div>
      {isCollapsed && createPortal(
        <span className={`strip-label ${label ? 'shown' : ''}`} style={label ? { transform: `translate(${label.left + 10}px, ${label.top}px) translateY(-50%)` } : undefined} aria-hidden="true">
          {label?.text}
        </span>,
        document.body
      )}
    </aside>
  );
};
