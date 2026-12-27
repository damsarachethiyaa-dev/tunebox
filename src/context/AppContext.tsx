import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { audius, onlySongs } from '../data/audius';
import { isCatalogId, setHomeStore } from '../data/catalog';
import { hasYouTube } from '../data/youtube';
import { setSongVersion, videosFor, type SongVersion } from '../data/match';
import { partOf } from '../data/moment';
import { setPictureQuality, type PictureQuality } from '../data/pictures';
import { nameKey } from '../data/names';
import { songsLike } from '../data/recommend';
import { guessRegion, REGIONS } from '../data/regions';
import type { Signals } from '../data/taste';
import { isAudiusId } from '../data/music';
import { artistStore, collectionStore, trackStore } from '../data/entities';
import { formatTime, type Artist, type Collection, type EntityKind, type LibraryEntry, type OwnPlaylist, type Track } from '../data/types';
import { player } from '../audio/playback';
import { progress } from '../audio/progress';
import { sleep } from '../audio/sleep';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { parseHash, routeToHash, type Route } from '../router';
import {
  asFlag,
  asHistory,
  asIds,
  asLibrary,
  asNumber,
  asPlaylists,
  asText,
  asVisits,
  loadPhoto,
  loadSaved,
  savePhoto,
  writeSaved,
  type PlayCount,
  type Saved,
  type Visit,
} from '../storage';

export type { Route };
export type RightPanelMode = 'now-playing' | 'queue' | 'hidden';
export type SidebarMode = 'collapsed' | 'default' | 'expanded';
export type RepeatMode = 'off' | 'all' | 'one';
export type LibrarySortMode = 'Recently added' | 'Alphabetical' | 'Creator';
export type LibraryViewMode = 'compact-list' | 'default-list' | 'compact-grid' | 'default-grid';
export type EqBands = [number, number, number, number, number, number];
/** A list of songs, or a way to get it */
export type TrackSource = Track[] | (() => Promise<Track[]>);

export type ContextMenuTarget =
  | { kind: 'track'; track: Track; /** Set inside one of your own playlists */ playlistId?: string }
  | { kind: 'artist'; artist: Artist }
  | { kind: 'collection'; collection: Collection }
  | { kind: 'own-playlist'; playlist: OwnPlaylist };
export type ContextMenuState = ContextMenuTarget & { x: number; y: number };

export interface UserSettings {
  evenVolume: boolean;
  showNowPlayingOnPlay: boolean;
  enableContextShortcuts: boolean;
  showCanvas: boolean;
  /** Add similar songs when the queue runs out */
  keepPlaying: boolean;
  /** In the Windows app: closing the window doesn't stop the music */
  playInBackground: boolean;
  pictures: PictureQuality;
  /** What plays for a famous song: the album's recording or the music video */
  songVersion: SongVersion;
  /** Fewer moving things */
  calm: boolean;
  /** Learn from what is played. Off is private listening. */
  learn: boolean;
  alertReleases: boolean;
  alertPicks: boolean;
  alertPopups: boolean;
  /** Through the computer or phone, while TuneBox is open in another tab */
  alertSystem: boolean;
  eqBands: EqBands;
}
type Flag = { [K in keyof UserSettings]: UserSettings[K] extends boolean ? K : never }[keyof UserSettings];

const DEFAULT_SETTINGS: UserSettings = {
  evenVolume: false,
  showNowPlayingOnPlay: true,
  enableContextShortcuts: true,
  showCanvas: true,
  keepPlaying: true,
  playInBackground: true,
  pictures: 'best',
  songVersion: 'album',
  calm: false,
  learn: true,
  alertReleases: true,
  alertPicks: true,
  alertPopups: true,
  alertSystem: false,
  eqBands: [0, 0, 0, 0, 0, 0],
};

/** Many artists have two YouTube channels, like EminemMusic and EminemVEVO. Following one is following both. */
function isSameArtist(a: string, b: string): boolean {
  if (a === b) return true;
  if (isAudiusId(a) || isAudiusId(b)) return false;
  const [one, two] = [artistStore.get(a), artistStore.get(b)];
  return !!one && !!two && nameKey(one.name) === nameKey(two.name);
}

const PAGE_TITLE = 'TuneBox: play any song';
const IS_PHONE_APP = Boolean((window as { tuneboxDesktop?: { phone?: boolean } }).tuneboxDesktop?.phone);
const DEFAULT_NAME = 'Listener';
const HISTORY_LIMIT = 300;
const QUEUE_SAVE_LIMIT = 200;
/** Songs in a row that may fail before we stop trying */
const MAX_SKIPS = 3;

export interface Toast {
  text: string;
  kind: 'done' | 'info' | 'problem';
}

interface AppContextValue {
  // Routing
  route: Route;
  navIndex: number;
  navIsBack: boolean;
  navigate: (next: Route) => void;
  goBack: () => void;
  goForward: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  copyLink: (route: Route, label: string) => void;

  // Search
  searchQuery: string;
  setSearchQuery: (q: string) => void;

  // Playback. The song position lives in audio/progress.ts
  currentTrack: Track | null;
  isPlaying: boolean;
  /** Playing was asked for, but the sound hasn't arrived yet */
  isLoadingSong: boolean;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  /** Songs still to come, in the order they will play */
  upNext: Track[];
  playTrack: (track: Track, contextTracks?: Track[], from?: string) => void;
  /** True while music started from this place ("album:abc") is playing */
  isPlayingFrom: (from: string) => boolean;
  /** Play button for a place: starts it, or pauses and resumes it if it is already on */
  togglePlayFrom: (from: string, source: TrackSource) => void;
  /** `first` puts it before the songs that were added earlier */
  addToQueue: (track: Track, first?: boolean) => void;
  /** `to` counts from the song after the current one */
  moveInQueue: (id: string, to: number) => void;
  removeFromQueue: (id: string) => void;
  /** Everything after the current song */
  clearQueue: () => void;
  startSongRadio: (track: Track) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (sec: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;

  // Library
  displayName: string;
  setDisplayName: (name: string) => void;
  /** Newest first */
  likedIds: string[];
  isLiked: (trackId: string) => boolean;
  toggleLikeTrack: (track: Track) => void;
  library: LibraryEntry[];
  inLibrary: (kind: EntityKind, id: string) => boolean;
  toggleFollowArtist: (artist: Artist) => void;
  toggleSaveCollection: (collection: Collection) => void;
  ownPlaylists: OwnPlaylist[];
  createPlaylist: (firstTrack?: Track) => void;
  /** A new playlist with these songs in it */
  savePlaylist: (title: string, tracks: Track[]) => void;
  /** Puts a song before another one, or at the end */
  moveInPlaylist: (id: string, trackId: string, before?: string) => void;
  renamePlaylist: (id: string, title: string) => void;
  deletePlaylist: (id: string) => void;
  addTrackToPlaylist: (track: Track, playlistId: string) => void;
  removeTrackFromPlaylist: (track: Track, playlistId: string) => void;
  history: PlayCount[];
  /** Where music was played from lately, for jumping back in */
  visits: Visit[];
  /** Forgets what was played, so recommendations start over */
  forgetHistory: () => void;
  /** Never suggest this song, or anything by this artist, again */
  hideTrack: (track: Track) => void;
  hideArtist: (artist: { id: string; name: string }) => void;
  hiddenCount: number;
  showHidden: () => void;
  /** Their own picture, or '' */
  photo: string;
  setPhoto: (photo: string) => void;
  /** What recommendations are based on, as it is right now */
  signals: () => Signals;
  librarySort: LibrarySortMode;
  setLibrarySort: (s: LibrarySortMode) => void;
  /** Country for the trending chart */
  region: string;
  setRegion: (code: string) => void;
  libraryView: LibraryViewMode;
  setLibraryView: (v: LibraryViewMode) => void;

  // Settings
  settings: UserSettings;
  updateSettings: (patch: Partial<UserSettings>) => void;
  setEqBand: (bandIndex: number, gainDb: number) => void;
  applyEqPreset: (gains: EqBands, name: string) => void;

  // Layout, Menus & Overlays
  sidebarMode: SidebarMode;
  setSidebarMode: (m: SidebarMode) => void;
  /** Side panel widths the user dragged to; null means the default */
  libraryWidth: number | null;
  setLibraryWidth: (width: number | null) => void;
  panelWidth: number | null;
  setPanelWidth: (width: number | null) => void;
  mobileLibraryOpen: boolean;
  setMobileLibraryOpen: (open: boolean) => void;
  rightPanelMode: RightPanelMode;
  setRightPanelMode: (m: RightPanelMode) => void;
  showFullscreen: boolean;
  setShowFullscreen: (v: boolean) => void;
  showMiniplayer: boolean;
  setShowMiniplayer: (v: boolean) => void;
  contextMenu: ContextMenuState | null;
  openContextMenu: (e: React.MouseEvent, target: ContextMenuTarget) => void;
  closeContextMenu: () => void;
  detailsTrack: Track | null;
  setDetailsTrack: (t: Track | null) => void;
  /** "All" or a genre name */
  homeFilter: string;
  setHomeFilter: (f: string) => void;

  // Toast
  toast: Toast | null;
  showToast: (text: string, kind?: Toast['kind']) => void;
}

/** The app's state, outside React's context so that a change redraws only what shows it */
interface Store {
  value: AppContextValue;
  listeners: Set<() => void>;
  subscribe: (notify: () => void) => () => void;
}
function createStore(): Store {
  const listeners = new Set<() => void>();
  return {
    value: null as unknown as AppContextValue,
    listeners,
    subscribe: (notify) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
  };
}
const AppContext = createContext<Store | null>(null);

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const unique = (tracks: Track[]): Track[] => [...new Map(tracks.map((t) => [t.id, t])).values()];

interface NavState {
  route: Route;
  index: number;
  last: number;
  isBack: boolean;
}

function readNav(): NavState {
  const { route } = parseHash(window.location.hash);
  const index = Number((window.history.state as { index?: number } | null)?.index ?? 0);
  if (window.history.state?.index === undefined) {
    window.history.replaceState({ index }, '', window.location.hash || '#/');
  }
  return { route, index, last: index, isBack: false };
}

/** Everything that survives a refresh, checked and with defaults filled in */
function readSaved() {
  const s: Saved = loadSaved();
  const old = (s.settings ?? {}) as Partial<UserSettings>;
  const flag = (key: Flag) => asFlag(old[key], DEFAULT_SETTINGS[key]);
  const bands = Array.isArray(old.eqBands) ? old.eqBands : [];
  const queueIds = asIds(s.queueIds);
  const baseIds = asIds(s.baseIds);

  return {
    displayName: asText<string>(s.displayName, DEFAULT_NAME).trim() || DEFAULT_NAME,
    likedIds: asIds(s.likedIds),
    library: asLibrary(s.library),
    ownPlaylists: asPlaylists(s.ownPlaylists),
    history: asHistory(s.history),
    visits: asVisits(s.visits),
    hiddenIds: asIds(s.hiddenIds),
    hiddenArtistIds: asIds(s.hiddenArtistIds),
    region: asText<string>(s.region, guessRegion(), REGIONS),
    librarySort: asText<LibrarySortMode>(s.librarySort, 'Recently added', ['Recently added', 'Alphabetical', 'Creator']),
    libraryView: asText<LibraryViewMode>(s.libraryView, 'default-list', ['compact-list', 'default-list', 'compact-grid', 'default-grid']),
    sidebarMode: asText<SidebarMode>(s.librarySize, 'collapsed', ['collapsed', 'default', 'expanded']),
    libraryWidth: typeof s.libraryWidth === 'number' ? asNumber(s.libraryWidth, 293, 240, 480) : null,
    panelWidth: typeof s.panelWidth === 'number' ? asNumber(s.panelWidth, 310, 260, 520) : null,
    panelMode: asText<RightPanelMode>(s.panelMode, 'now-playing', ['now-playing', 'queue', 'hidden']),
    settings: {
      evenVolume: flag('evenVolume'),
      showNowPlayingOnPlay: flag('showNowPlayingOnPlay'),
      enableContextShortcuts: flag('enableContextShortcuts'),
      showCanvas: flag('showCanvas'),
      keepPlaying: flag('keepPlaying'),
      playInBackground: flag('playInBackground'),
      pictures: asText<PictureQuality>(old.pictures, 'best', ['best', 'auto', 'saver']),
      songVersion: asText<SongVersion>(old.songVersion, 'album', ['album', 'video']),
      calm: flag('calm'),
      learn: flag('learn'),
      alertReleases: flag('alertReleases'),
      alertPicks: flag('alertPicks'),
      alertPopups: flag('alertPopups'),
      alertSystem: flag('alertSystem'),
      eqBands: DEFAULT_SETTINGS.eqBands.map((d, i) => asNumber(bands[i], d, -12, 12)) as EqBands,
    },
    volume: asNumber(s.volume, 0.7, 0, 1),
    muted: asFlag(s.muted, false),
    shuffle: asFlag(s.shuffle, false),
    repeat: asText<RepeatMode>(s.repeat, 'off', ['off', 'all', 'one']),
    currentId: asIds([s.currentId])[0] ?? null,
    queueIds,
    baseIds: baseIds.length > 0 ? baseIds : queueIds,
    playingFrom: typeof s.playingFrom === 'string' ? s.playingFrom : null,
    position: Math.floor(asNumber(s.position, 0, 0, 86400)),
  };
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [saved] = useState(readSaved);

  const [nav, setNav] = useState<NavState>(readNav);
  const [searchQuery, setSearchQueryState] = useState(() => parseHash(window.location.hash).query);

  const [displayName, setDisplayName] = useState(saved.displayName);
  const [homeFilter, setHomeFilter] = useState('All');
  const [region, setRegion] = useState(saved.region);
  const [sidebarMode, setSidebarMode] = useState(saved.sidebarMode);
  const [libraryWidth, setLibraryWidth] = useState(saved.libraryWidth);
  const [panelWidth, setPanelWidth] = useState(saved.panelWidth);
  const [mobileLibraryOpen, setMobileLibraryOpen] = useState(false);
  const [panelMode, setPanelMode] = useState(saved.panelMode);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [librarySort, setLibrarySort] = useState(saved.librarySort);
  const [libraryView, setLibraryView] = useState(saved.libraryView);

  const [showFullscreen, setShowFullscreen] = useState(false);
  const [showMiniplayer, setShowMiniplayer] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [detailsTrack, setDetailsTrack] = useState<Track | null>(null);
  const [settings, setSettings] = useState<UserSettings>(saved.settings);

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [baseQueue, setBaseQueue] = useState<Track[]>([]);
  const [playingFrom, setPlayingFrom] = useState(saved.playingFrom);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingSong, setIsLoadingSong] = useState(false);
  const [volume, setVolumeState] = useState(saved.volume);
  const [isMuted, setIsMuted] = useState(saved.muted);
  const [shuffle, setShuffle] = useState(saved.shuffle);
  const [repeat, setRepeat] = useState(saved.repeat);

  const [likedIds, setLikedIds] = useState(saved.likedIds);
  const [library, setLibrary] = useState(saved.library);
  const [ownPlaylists, setOwnPlaylists] = useState(saved.ownPlaylists);
  const [history, setHistory] = useState(saved.history);
  const [visits, setVisits] = useState(saved.visits);
  const [hiddenIds, setHiddenIds] = useState(saved.hiddenIds);
  const [hiddenArtistIds, setHiddenArtistIds] = useState(saved.hiddenArtistIds);
  const [photo, setPhotoState] = useState(loadPhoto);

  /** Latest values for callbacks and player events, so none of them can act on old state */
  const latest = { nav, searchQuery, currentTrack, queue, baseQueue, playingFrom, isPlaying, isMuted, volume, shuffle, repeat, likedIds, library, ownPlaylists, history, settings, region, hiddenIds, hiddenArtistIds };
  const live = useRef(latest);
  live.current = latest;
  // Before anything below draws a picture
  setPictureQuality(settings.pictures);

  /* ---------------------------------------------------------------- Toast */
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef(0);
  const showToast = useCallback((text: string, kind: Toast['kind'] = 'done') => {
    setToast({ text, kind });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  /* --------------------------------------------------------------- Routing */
  const closeOverlays = useCallback(() => {
    setContextMenu(null);
    setDrawerOpen(false);
    setMobileLibraryOpen(false);
  }, []);

  const navigate = useCallback(
    (next: Route) => {
      if ('id' in next && !next.id) {
        showToast("There's no page for that", 'problem');
        return;
      }
      closeOverlays();
      const { nav: now, searchQuery: q } = live.current;
      const hash = routeToHash(next, q);
      if (hash === routeToHash(now.route, q)) return;
      const index = now.index + 1;
      window.history.pushState({ index }, '', hash);
      const state = { route: next, index, last: index, isBack: false };
      live.current.nav = state;
      setNav(state);
      if (next.page !== 'search') {
        live.current.searchQuery = '';
        setSearchQueryState('');
      }
    },
    [closeOverlays, showToast]
  );

  useEffect(() => {
    const onPop = () => {
      closeOverlays();
      const { route, query } = parseHash(window.location.hash);
      const known = (window.history.state as { index?: number } | null)?.index;
      setNav((prev) => {
        const index = known ?? prev.index + 1;
        return { route, index, last: known === undefined ? index : Math.max(prev.last, index), isBack: known !== undefined };
      });
      if (known === undefined) {
        // An address typed by hand is a new step, not a step back
        window.history.replaceState({ index: live.current.nav.index + 1 }, '', window.location.hash || '#/');
      }
      live.current.searchQuery = route.page === 'search' ? query : '';
      setSearchQueryState(live.current.searchQuery);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [closeOverlays]);

  const goBack = useCallback(() => window.history.back(), []);
  const goForward = useCallback(() => window.history.forward(), []);

  const setSearchQuery = useCallback((q: string) => {
    live.current.searchQuery = q;
    setSearchQueryState(q);
    const { nav: now } = live.current;
    if (now.route.page === 'search') {
      window.history.replaceState({ index: now.index }, '', routeToHash(now.route, q));
    }
  }, []);

  const copyLink = useCallback(
    (route: Route, label: string) => {
      const url = `${window.location.origin}${window.location.pathname}${routeToHash(route)}`;
      const copied = navigator.clipboard?.writeText(url) ?? Promise.reject(new Error('no clipboard'));
      copied.then(
        () => showToast(`Copied link to ${label}`),
        () => showToast("Couldn't copy the link. Your browser blocked it.", 'problem')
      );
    },
    [showToast]
  );

  useEffect(() => {
    document.title = isPlaying && currentTrack ? `${currentTrack.title} • ${currentTrack.artist}` : PAGE_TITLE;
  }, [isPlaying, currentTrack]);

  /* -------------------------------------------------------------- Playback */
  const skipped = useRef(0);

  /** The song being listened to, and for how long it has really been playing */
  const listening = useRef({ id: '', seconds: 0, at: 0, counted: false });
  const mark = useCallback((id: string, what: 'full' | 'skips') => {
    if (!live.current.settings.learn) return;
    setHistory((prev) => prev.map((h) => (h.id === id ? { ...h, [what]: h[what] + 1 } : h)));
  }, []);
  const heard = useCallback(
    (sec: number) => {
      const now = listening.current;
      const step = sec - now.at;
      now.at = sec;
      // Jumps are someone moving along the bar, not listening
      if (step <= 0 || step > 2) return;
      now.seconds += step;
      const length = live.current.currentTrack?.durationSec || 180;
      if (now.counted || now.seconds < Math.min(45, length / 2)) return;
      now.counted = true;
      mark(now.id, 'full');
      // Find the next video ahead of time, so it starts without a wait
      const { queue: list, currentTrack: current } = live.current;
      const next = list[list.findIndex((t) => t.id === current?.id) + 1];
      if (next && isCatalogId(next.id)) void videosFor(next.id).catch(() => undefined);
    },
    [mark]
  );

  /** The song stopped because the internet did, and nobody pressed pause since */
  const awaitsInternet = useRef(false);
  const loadingRef = useRef(false);
  loadingRef.current = isLoadingSong;
  const startSong = useCallback((track: Track, atSec = 0) => {
    awaitsInternet.current = false;
    trackStore.add([track]);
    const before = listening.current;
    if (before.id !== track.id || atSec === 0) {
      // Never started (0 seconds) is a loading problem, not an opinion
      if (before.id && before.id !== track.id && !before.counted && before.seconds >= 1 && before.seconds < 20) mark(before.id, 'skips');
      listening.current = { id: track.id, seconds: 0, at: atSec, counted: false };
    }
    progress.set(Math.floor(atSec));
    setCurrentTrack(track);
    setIsPlaying(true);
    player.play(track.id, atSec);
    if (atSec > 0 || !live.current.settings.learn) return;
    setHistory((prev) => {
      const before = prev.find((h) => h.id === track.id);
      const entry = { id: track.id, artistId: track.artistId, count: (before?.count ?? 0) + 1, last: Date.now(), full: before?.full ?? 0, skips: before?.skips ?? 0, parts: [0, 1, 2, 3].map((n) => (before?.parts[n] ?? 0) + Number(n === partOf())) };
      return [entry, ...prev.filter((h) => h.id !== track.id)].slice(0, HISTORY_LIMIT);
    });
  }, [mark]);
  const forgetHistory = useCallback(() => {
    setHistory([]);
    setVisits([]);
  }, []);

  const pause = useCallback(() => {
    awaitsInternet.current = false;
    setIsPlaying(false);
    setIsLoadingSong(false);
    player.pause();
  }, []);

  const playTrack = useCallback(
    (track: Track, contextTracks?: Track[], from?: string) => {
      const now = live.current;
      if (from && now.settings.learn && asVisits([{ key: from, at: 0 }]).length > 0) {
        setVisits((prev) => [{ key: from, at: Date.now() }, ...prev.filter((v) => v.key !== from)].slice(0, 20));
      }
      if (contextTracks && contextTracks.length > 0) {
        const all = unique(contextTracks.some((t) => t.id === track.id) ? contextTracks : [track, ...contextTracks]);
        setBaseQueue(all);
        setQueue(now.shuffle ? [track, ...shuffled(all.filter((t) => t.id !== track.id))] : all);
        setPlayingFrom(from ?? null);
      } else if (!now.queue.some((t) => t.id === track.id)) {
        // Slot it in after the current song so "next" carries on from there
        const insert = (list: Track[]) => {
          const at = list.findIndex((t) => t.id === now.currentTrack?.id) + 1;
          return [...list.slice(0, at), track, ...list.slice(at)];
        };
        setBaseQueue(insert);
        setQueue(insert);
        setPlayingFrom(from ?? null);
      }
      skipped.current = 0;
      if (now.currentTrack?.id === track.id) player.seek(0);
      startSong(track);
      if (now.settings.showNowPlayingOnPlay) {
        setPanelMode((prev) => (prev === 'hidden' ? 'now-playing' : prev));
      }
    },
    [startSong]
  );

  const togglePlay = useCallback(() => {
    const now = live.current;
    if (!now.currentTrack) {
      audius.trending(undefined, 40).then(
        (tracks) => {
          const songs = onlySongs(tracks);
          if (songs[0]) playTrack(songs[0], songs, 'section:trending');
        },
        () => showToast("Can't load songs right now", 'problem')
      );
    } else if (now.isPlaying) {
      pause();
    } else {
      startSong(now.currentTrack, Math.max(progress.get(), 0.01));
    }
  }, [pause, playTrack, showToast, startSong]);

  const isPlayingFrom = useCallback(
    (from: string) => isPlaying && playingFrom === from,
    [isPlaying, playingFrom]
  );

  const togglePlayFrom = useCallback(
    (from: string, source: TrackSource) => {
      const now = live.current;
      if (now.playingFrom === from && now.currentTrack) {
        togglePlay();
        return;
      }
      const start = (tracks: Track[]) => {
        if (tracks.length === 0) showToast('There are no songs here to play', 'problem');
        else playTrack(now.shuffle ? shuffled(tracks)[0] : tracks[0], tracks, from);
      };
      if (Array.isArray(source)) start(source);
      else source().then(start, () => showToast("Can't load songs right now", 'problem'));
    },
    [playTrack, showToast, togglePlay]
  );

  /** `ended` is true when a song finished by itself, false when Next was pressed */
  const advance = useCallback(
    (ended: boolean) => {
      const now = live.current;
      if (!now.currentTrack) return;
      if (ended && sleep.stopsHere()) {
        pause();
        player.seek(0);
        progress.set(0);
        return;
      }
      if (ended && now.repeat === 'one') {
        player.seek(0);
        startSong(now.currentTrack);
        return;
      }
      const next = now.queue[now.queue.findIndex((t) => t.id === now.currentTrack!.id) + 1];
      if (next) {
        startSong(next);
      } else if (ended && now.repeat === 'off') {
        pause();
        player.seek(0);
        progress.set(0);
      } else {
        const again = now.shuffle ? shuffled(now.baseQueue) : now.queue;
        if (now.shuffle) setQueue(again);
        const firstSong = again[0] ?? now.currentTrack;
        if (firstSong.id === now.currentTrack.id) player.seek(0);
        startSong(firstSong);
      }
    },
    [pause, startSong]
  );
  const nextTrack = useCallback(() => {
    skipped.current = 0;
    advance(false);
  }, [advance]);

  const seek = useCallback((sec: number) => {
    const { currentTrack: track } = live.current;
    if (!track) return;
    const at = Math.max(0, Math.min(track.durationSec - 1, sec));
    progress.set(Math.floor(at));
    player.seek(at);
  }, []);

  const prevTrack = useCallback(() => {
    const now = live.current;
    if (!now.currentTrack) return;
    const idx = now.queue.findIndex((t) => t.id === now.currentTrack!.id);
    const prev = now.queue[idx - 1] ?? (now.repeat === 'all' ? now.queue[now.queue.length - 1] : undefined);
    if (progress.get() > 3 || !prev) seek(0);
    else startSong(prev);
  }, [seek, startSong]);

  useEffect(
    () =>
      player.listen({
        onTime: (sec) => {
          progress.set(Math.floor(sec));
          heard(sec);
        },
        onDuration: (sec) => {
          const track = live.current.currentTrack;
          // Pasted links have no length yet, and a catalogue song's video can be longer than the song
          if (!track || !(sec > 0) || Math.abs(track.durationSec - sec) < 2) return;
          if (track.durationSec > 0 && !isCatalogId(track.id)) return;
          const known = { ...track, durationSec: Math.round(sec), durationStr: formatTime(sec) };
          trackStore.add([known]);
          setCurrentTrack(known);
        },
        onLoading: () => setIsLoadingSong(true),
        onPlaying: () => {
          skipped.current = 0;
          setIsPlaying(true);
          setIsLoadingSong(false);
        },
        // Also covers headphones being unplugged and the phone's own pause button
        onPaused: () => {
          setIsPlaying(false);
          setIsLoadingSong(false);
        },
        onBlocked: () => {
          setIsPlaying(false);
          setIsLoadingSong(false);
          showToast('Press play to start the music', 'info');
        },
        onEnded: () => advance(true),
        onError: () => {
          const title = live.current.currentTrack?.title ?? 'This song';
          if (!hasYouTube && live.current.currentTrack && isCatalogId(live.current.currentTrack.id)) {
            pause();
            showToast('Famous songs need a free YouTube key. Add yours in Settings', 'info');
            return;
          }
          // Without internet the next song wouldn't load either: this one goes on when it's back
          if (!navigator.onLine) {
            awaitsInternet.current = true;
            setIsLoadingSong(true);
            showToast('No internet. The music goes on when it is back', 'info');
            return;
          }
          skipped.current++;
          const hasNext = live.current.queue.length > 1;
          if (skipped.current > MAX_SKIPS || !hasNext) {
            pause();
            showToast(`Can't play "${title}" right now`, 'problem');
          } else {
            showToast(`Skipped "${title}": it wouldn't load`, 'problem');
            advance(false);
          }
        },
      }),
    [advance, heard, pause, showToast]
  );
  useEffect(() => () => player.stop(), []);
  useEffect(() => {
    const goOn = () => {
      const { currentTrack: track } = live.current;
      if (!track || !(awaitsInternet.current || loadingRef.current)) return;
      // From scratch: what was half loaded won't come any more
      player.stop();
      startSong(track, Math.max(progress.get(), 0.01));
    };
    window.addEventListener('online', goOn);
    return () => window.removeEventListener('online', goOn);
  }, [startSong]);

  const signals = useCallback((): Signals => {
    const now = live.current;
    return {
      history: now.history,
      likedIds: now.likedIds,
      followedIds: now.library.filter((e) => e.kind === 'artist').map((e) => e.id),
      playlistTrackIds: now.ownPlaylists.flatMap((pl) => pl.trackIds),
      hiddenIds: now.hiddenIds,
      hiddenArtistIds: now.hiddenArtistIds,
    };
  }, []);

  // On the last song, line up similar ones so the music doesn't stop
  const isLast = !!currentTrack && queue[queue.length - 1]?.id === currentTrack.id;
  const shouldExtend = settings.keepPlaying && isPlaying && isLast && repeat === 'off';
  const extended = useRef('');
  useEffect(() => {
    const seed = live.current.currentTrack;
    if (!shouldExtend || !seed || extended.current === seed.id) return;
    extended.current = seed.id;
    songsLike(seed, signals(), live.current.region).then(
      (songs) => {
        const now = live.current;
        // The queue may have changed while we were looking
        if (now.queue[now.queue.length - 1]?.id !== seed.id || now.currentTrack?.id !== seed.id) return;
        const have = new Set(now.queue.map((t) => t.id));
        const more = songs.filter((t) => !have.has(t.id));
        setQueue((prev) => [...prev, ...more]);
        setBaseQueue((prev) => [...prev, ...more]);
      },
      () => {
        extended.current = '';
      }
    );
  }, [shouldExtend, currentTrack?.id, signals]);

  // Bring back the last song and queue, ready to press play
  useEffect(() => {
    const { currentId, queueIds, baseIds, position } = saved;
    if (!currentId) return;
    let current = true;
    void trackStore.load([currentId, ...queueIds, ...baseIds]).then(() => {
      const track = trackStore.get(currentId);
      if (!current || !track || live.current.currentTrack) return;
      const songs = (ids: string[]) => ids.flatMap((id) => trackStore.get(id) ?? []);
      setCurrentTrack(track);
      setQueue(songs(queueIds));
      setBaseQueue(songs(baseIds));
      progress.set(Math.min(position, Math.max(0, track.durationSec - 1)));
    });
    return () => {
      current = false;
    };
  }, [saved]);

  // Lock screen, headphone and keyboard media buttons
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = currentTrack
      ? new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.artist,
          artwork: [{ src: new URL(currentTrack.coverUrl, window.location.href).href, sizes: '480x480' }],
        })
      : null;
  }, [currentTrack]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [isPlaying]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const session = navigator.mediaSession;
    const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', togglePlay],
      ['pause', pause],
      ['nexttrack', nextTrack],
      ['previoustrack', prevTrack],
      ['seekto', (d) => d.seekTime !== undefined && seek(d.seekTime)],
    ];
    actions.forEach(([name, run]) => session.setActionHandler(name, run));
    return () => actions.forEach(([name]) => session.setActionHandler(name, null));
  }, [togglePlay, pause, nextTrack, prevTrack, seek]);

  const toggleShuffle = useCallback(() => {
    const now = live.current;
    const others = now.baseQueue.filter((t) => t.id !== now.currentTrack?.id);
    if (now.shuffle) setQueue(now.baseQueue);
    else setQueue(now.currentTrack ? [now.currentTrack, ...shuffled(others)] : shuffled(others));
    setShuffle(!now.shuffle);
  }, []);

  const cycleRepeat = useCallback(
    () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    []
  );

  /** Songs the user queued by hand play before the rest, in the order they were added */
  const queuedByHand = useRef<string[]>([]);
  const addToQueue = useCallback(
    (track: Track, first = false) => {
      const now = live.current;
      if (!now.currentTrack) {
        playTrack(track, [track]);
        return;
      }
      if (now.currentTrack.id === track.id) {
        showToast(`"${track.title}" is playing now`, 'info');
        return;
      }
      const insert = (list: Track[]) => {
        const rest = list.filter((t) => t.id !== track.id);
        let at = rest.findIndex((t) => t.id === now.currentTrack?.id) + 1;
        while (!first && rest[at] && queuedByHand.current.includes(rest[at].id)) at++;
        return [...rest.slice(0, at), track, ...rest.slice(at)];
      };
      const nextQueue = insert(now.queue);
      setQueue(nextQueue);
      setBaseQueue(insert(now.baseQueue));
      queuedByHand.current = [...queuedByHand.current.filter((id) => id !== track.id), track.id];
      showToast(first ? `"${track.title}" plays next` : `Added "${track.title}" to queue`);
    },
    [playTrack, showToast]
  );
  const removeFromQueue = useCallback((id: string) => {
    const keep = (list: Track[]) => list.filter((t) => t.id !== id || t.id === live.current.currentTrack?.id);
    setQueue(keep);
    setBaseQueue(keep);
    queuedByHand.current = queuedByHand.current.filter((queued) => queued !== id);
  }, []);
  const moveInQueue = useCallback((id: string, to: number) => {
    const now = live.current;
    const at = now.queue.findIndex((t) => t.id === now.currentTrack?.id);
    const wraps = now.repeat === 'all' && at > 0 && !now.shuffle;
    const next = wraps ? [...now.queue.slice(at + 1), ...now.queue.slice(0, at)] : now.queue.slice(at + 1);
    const from = next.findIndex((t) => t.id === id);
    if (from < 0 || from === to) return;
    const [song] = next.splice(from, 1);
    next.splice(to, 0, song);
    const all = wraps ? [now.queue[at], ...next] : [...now.queue.slice(0, at + 1), ...next];
    setQueue(all);
    // With shuffle on, the original order stays for when it is turned off
    if (!now.shuffle) setBaseQueue(all);
  }, []);
  const clearQueue = useCallback(() => {
    const { currentTrack: current } = live.current;
    setQueue(current ? [current] : []);
    setBaseQueue(current ? [current] : []);
    queuedByHand.current = [];
  }, []);
  useEffect(() => {
    // Once a queued song plays it is no longer waiting
    queuedByHand.current = queuedByHand.current.filter((id) => id !== currentTrack?.id);
  }, [currentTrack]);

  const startSongRadio = useCallback(
    (track: Track) => {
      showToast(`Finding songs like "${track.title}"`, 'info');
      songsLike(track, signals(), live.current.region).then(
        (songs) => playTrack(track, [track, ...songs], `radio:${track.id}`),
        () => showToast("Can't load songs right now", 'problem')
      );
    },
    [playTrack, showToast, signals]
  );

  const upNext = useMemo(() => {
    const idx = queue.findIndex((t) => t.id === currentTrack?.id);
    const after = queue.slice(idx + 1);
    return repeat === 'all' && idx > 0 && !shuffle ? [...after, ...queue.slice(0, idx)] : after;
  }, [queue, currentTrack, repeat, shuffle]);

  const setVolume = useCallback((v: number) => {
    const next = Math.max(0, Math.min(1, v));
    setVolumeState(next);
    setIsMuted(next === 0);
  }, []);
  const toggleMute = useCallback(() => {
    const now = live.current;
    if (now.isMuted && now.volume === 0) setVolumeState(0.5);
    setIsMuted(!now.isMuted);
  }, []);

  useEffect(() => setHomeStore(region), [region]);
  useEffect(() => setSongVersion(settings.songVersion), [settings.songVersion]);
  useEffect(() => {
    document.documentElement.classList.toggle('calm', settings.calm);
  }, [settings.calm]);
  // The Android app has no volume bar: it plays at full volume and the phone's own buttons decide
  const loudness = IS_PHONE_APP ? 1 : volume;
  useEffect(() => player.setVolume(loudness), [loudness]);
  useEffect(() => {
    sleep.connect({ stop: pause, fade: (part) => player.setVolume(loudness * part) });
    return () => sleep.connect(null);
  }, [pause, loudness]);
  useEffect(() => player.setMuted(!IS_PHONE_APP && isMuted), [isMuted]);
  useEffect(() => player.setEvenVolume(settings.evenVolume), [settings.evenVolume]);
  useEffect(() => player.setEqBands(settings.eqBands), [settings.eqBands]);

  /* --------------------------------------------------------------- Library */
  const likedSet = useMemo(() => new Set(likedIds), [likedIds]);
  const isLiked = useCallback((id: string) => likedSet.has(id), [likedSet]);
  const librarySet = useMemo(() => new Set(library.map((e) => `${e.kind}:${e.id}`)), [library]);
  const inLibrary = useCallback(
    (kind: EntityKind, id: string) =>
      librarySet.has(`${kind}:${id}`) || (kind === 'artist' && library.some((e) => e.kind === 'artist' && isSameArtist(e.id, id))),
    [librarySet, library]
  );

  const toggleLikeTrack = useCallback(
    (track: Track) => {
      trackStore.add([track]);
      const liked = live.current.likedIds.includes(track.id);
      setLikedIds((prev) => (liked ? prev.filter((id) => id !== track.id) : [track.id, ...prev]));
      showToast(liked ? 'Removed from Liked Songs' : 'Added to Liked Songs');
    },
    [showToast]
  );

  /** Takes songs out of what's still to play, and moves on if one is playing now */
  const dropFromQueue = useCallback(
    (isIt: (t: Track) => boolean) => {
      const { currentTrack: current, isPlaying: playing } = live.current;
      if (current && playing && isIt(current)) nextTrack();
      const keep = (list: Track[]) => list.filter((t) => t.id === live.current.currentTrack?.id || !isIt(t));
      setQueue(keep);
      setBaseQueue(keep);
    },
    [nextTrack]
  );
  const hideTrack = useCallback(
    (track: Track) => {
      trackStore.add([track]);
      setHiddenIds((prev) => [track.id, ...prev.filter((id) => id !== track.id)]);
      setLikedIds((prev) => prev.filter((id) => id !== track.id));
      dropFromQueue((t) => t.id === track.id);
      showToast(`OK, no more "${track.title}"`);
    },
    [dropFromQueue, showToast]
  );
  const hideArtist = useCallback(
    (artist: { id: string; name: string }) => {
      setHiddenArtistIds((prev) => [artist.id, ...prev.filter((id) => id !== artist.id)]);
      dropFromQueue((t) => nameKey(t.artist) === nameKey(artist.name));
      showToast(`OK, ${artist.name} won't be suggested`);
    },
    [dropFromQueue, showToast]
  );
  const showHidden = useCallback(() => {
    setHiddenIds([]);
    setHiddenArtistIds([]);
    showToast('Everything can be suggested again');
  }, [showToast]);
  const setPhoto = useCallback(
    (next: string) => {
      setPhotoState(next);
      if (!savePhoto(next)) showToast("There's no room to save that picture", 'problem');
    },
    [showToast]
  );

  /** Adds or removes, and says which happened */
  const toggleEntry = useCallback((kind: EntityKind, id: string): boolean => {
    const isMatch = (e: LibraryEntry) => e.kind === kind && (e.id === id || (kind === 'artist' && isSameArtist(e.id, id)));
    const had = live.current.library.some(isMatch);
    setLibrary((prev) => (had ? prev.filter((e) => !isMatch(e)) : [{ kind, id, addedAt: Date.now() }, ...prev]));
    return !had;
  }, []);

  const toggleFollowArtist = useCallback(
    (artist: Artist) => {
      artistStore.add([artist]);
      showToast(toggleEntry('artist', artist.id) ? `Following ${artist.name}` : `Unfollowed ${artist.name}`);
    },
    [showToast, toggleEntry]
  );
  const toggleSaveCollection = useCallback(
    (collection: Collection) => {
      collectionStore.add([collection]);
      showToast(toggleEntry(collection.kind, collection.id) ? 'Added to Your Library' : 'Removed from Your Library');
    },
    [showToast, toggleEntry]
  );

  const savePlaylist = useCallback(
    (title: string, tracks: Track[]) => {
      trackStore.add(tracks);
      const playlist = { id: `my-${Date.now()}`, title: title.trim().slice(0, 80) || 'My playlist', trackIds: [...new Set(tracks.map((t) => t.id))] };
      setOwnPlaylists((prev) => [playlist, ...prev]);
      showToast(`Saved "${playlist.title}" to your library`);
      navigate({ page: 'playlist', id: playlist.id });
    },
    [navigate, showToast]
  );
  const createPlaylist = useCallback(
    (firstTrack?: Track) => {
      if (firstTrack) trackStore.add([firstTrack]);
      const taken = new Set(live.current.ownPlaylists.map((pl) => pl.title));
      let number = 1;
      while (taken.has(`My Playlist #${number}`)) number++;
      const playlist = {
        id: `my-${Date.now()}`,
        title: `My Playlist #${number}`,
        trackIds: firstTrack ? [firstTrack.id] : [],
      };
      setOwnPlaylists((prev) => [playlist, ...prev]);
      showToast(`Created "${playlist.title}"`);
      navigate({ page: 'playlist', id: playlist.id });
    },
    [navigate, showToast]
  );

  const editPlaylist = useCallback((id: string, change: (pl: OwnPlaylist) => OwnPlaylist) => {
    setOwnPlaylists((prev) => prev.map((pl) => (pl.id === id ? change(pl) : pl)));
  }, []);
  const renamePlaylist = useCallback(
    (id: string, title: string) => {
      const clean = title.trim().slice(0, 80);
      if (clean) editPlaylist(id, (pl) => ({ ...pl, title: clean }));
    },
    [editPlaylist]
  );
  const addTrackToPlaylist = useCallback(
    (track: Track, id: string) => {
      const target = live.current.ownPlaylists.find((pl) => pl.id === id);
      if (!target) return;
      if (target.trackIds.includes(track.id)) {
        showToast(`"${track.title}" is already in ${target.title}`, 'info');
        return;
      }
      trackStore.add([track]);
      editPlaylist(id, (pl) => ({ ...pl, trackIds: [...pl.trackIds, track.id] }));
      showToast(`Added "${track.title}" to ${target.title}`);
    },
    [editPlaylist, showToast]
  );
  const removeTrackFromPlaylist = useCallback(
    (track: Track, id: string) => {
      editPlaylist(id, (pl) => ({ ...pl, trackIds: pl.trackIds.filter((t) => t !== track.id) }));
      showToast(`Removed "${track.title}"`);
    },
    [editPlaylist, showToast]
  );
  const moveInPlaylist = useCallback(
    (id: string, trackId: string, before?: string) =>
      editPlaylist(id, (pl) => {
        const rest = pl.trackIds.filter((t) => t !== trackId);
        const at = before ? rest.indexOf(before) : -1;
        return { ...pl, trackIds: at < 0 ? [...rest, trackId] : [...rest.slice(0, at), trackId, ...rest.slice(at)] };
      }),
    [editPlaylist]
  );
  const deletePlaylist = useCallback(
    (id: string) => {
      const playlist = live.current.ownPlaylists.find((pl) => pl.id === id);
      if (!playlist) return;
      const { route } = live.current.nav;
      if (route.page === 'playlist' && route.id === id) navigate({ page: 'home' });
      setOwnPlaylists((prev) => prev.filter((pl) => pl.id !== id));
      showToast(`Deleted "${playlist.title}"`);
    },
    [navigate, showToast]
  );

  /* -------------------------------------------------------------- Settings */
  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => setSettings((prev) => ({ ...prev, ...patch })),
    []
  );
  const setEqBand = useCallback((bandIndex: number, gainDb: number) => {
    setSettings((prev) => {
      const eqBands = [...prev.eqBands] as EqBands;
      eqBands[bandIndex] = Math.max(-12, Math.min(12, gainDb));
      return { ...prev, eqBands };
    });
  }, []);
  const applyEqPreset = useCallback(
    (gains: EqBands, name: string) => {
      setSettings((prev) => ({ ...prev, eqBands: gains }));
      showToast(`Equalizer: ${name}`);
    },
    [showToast]
  );

  /* ---------------------------------------------------------------- Layout */
  // On narrow windows the now-playing panel is a drawer that only opens when asked for
  const isNarrow = useMediaQuery('(max-width: 860px)');
  const rightPanelMode: RightPanelMode = isNarrow && !drawerOpen ? 'hidden' : panelMode;
  const setRightPanelMode = useCallback(
    (mode: RightPanelMode) => {
      setDrawerOpen(mode !== 'hidden');
      // Closing the drawer on a phone shouldn't also close the panel on a wide screen
      if (mode !== 'hidden' || !isNarrow) setPanelMode(mode);
    },
    [isNarrow]
  );

  const openContextMenu = useCallback((e: React.MouseEvent, target: ContextMenuTarget) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ ...target, x: e.clientX, y: e.clientY });
  }, []);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  /* ---------------------------------------------------------------- Saving */
  const ids = (tracks: Track[]) => tracks.slice(0, QUEUE_SAVE_LIMIT).map((t) => t.id);
  // Until the last session's song is back, keep what was saved rather than an empty queue
  const restoring = !currentTrack && saved.currentId !== null;
  const toSave: Saved = {
    displayName, region, likedIds, library, ownPlaylists, history, visits, hiddenIds, hiddenArtistIds, librarySort, libraryView,
    librarySize: sidebarMode, libraryWidth, panelWidth, panelMode, settings, volume, muted: isMuted, shuffle, repeat, playingFrom,
    currentId: restoring ? saved.currentId : (currentTrack?.id ?? null),
    queueIds: restoring ? saved.queueIds : ids(queue),
    baseIds: restoring ? saved.baseIds : ids(baseQueue),
  };
  const toSaveRef = useRef(toSave);
  toSaveRef.current = toSave;
  const restoringRef = useRef(restoring);
  restoringRef.current = restoring;
  const save = useCallback(
    () => writeSaved({ ...toSaveRef.current, position: restoringRef.current ? saved.position : progress.get() }),
    [saved]
  );

  useEffect(() => {
    const timer = window.setTimeout(save, 200);
    return () => window.clearTimeout(timer);
  }, [
    save, displayName, region, likedIds, library, ownPlaylists, history, visits, hiddenIds, hiddenArtistIds, librarySort, libraryView, sidebarMode,
    libraryWidth, panelWidth, panelMode, settings, volume, isMuted, shuffle, repeat, currentTrack, queue, baseQueue,
    playingFrom, isPlaying,
  ]);
  useEffect(() => {
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [save]);

  const [store] = useState(createStore);
  store.value = {
    route: nav.route,
    navIndex: nav.index,
    navIsBack: nav.isBack,
    canGoBack: nav.index > 0,
    canGoForward: nav.index < nav.last,
    navigate, goBack, goForward, copyLink,
    searchQuery, setSearchQuery,
    currentTrack, isPlaying, isLoadingSong, volume, isMuted, shuffle, repeat, upNext,
    playTrack, isPlayingFrom, togglePlayFrom, addToQueue, removeFromQueue, moveInQueue, clearQueue, startSongRadio, togglePlay, nextTrack, prevTrack,
    seek, setVolume, toggleMute, toggleShuffle, cycleRepeat,
    displayName, setDisplayName, likedIds, isLiked, toggleLikeTrack, library, inLibrary, toggleFollowArtist,
    toggleSaveCollection, ownPlaylists, createPlaylist, savePlaylist, moveInPlaylist, renamePlaylist, deletePlaylist, addTrackToPlaylist,
    removeTrackFromPlaylist, history, visits, forgetHistory, hideTrack, hideArtist, hiddenCount: hiddenIds.length + hiddenArtistIds.length, showHidden, photo, setPhoto, signals, region, setRegion, librarySort, setLibrarySort, libraryView, setLibraryView,
    settings, updateSettings, setEqBand, applyEqPreset,
    sidebarMode, setSidebarMode, libraryWidth, setLibraryWidth, panelWidth, setPanelWidth,
    mobileLibraryOpen, setMobileLibraryOpen, rightPanelMode, setRightPanelMode,
    showFullscreen, setShowFullscreen, showMiniplayer, setShowMiniplayer,
    contextMenu, openContextMenu, closeContextMenu, detailsTrack, setDetailsTrack, homeFilter, setHomeFilter,
    toast, showToast,
  };
  useLayoutEffect(() => store.listeners.forEach((notify) => notify()));

  return <AppContext.Provider value={store}>{children}</AppContext.Provider>;
};

function useStore(): Store {
  const store = useContext(AppContext);
  if (!store) throw new Error('useApp must be used inside AppProvider');
  return store;
}

/** The app's state. A component is redrawn only when something it has read from here changes. */
export function useApp(): AppContextValue {
  const store = useStore();
  const used = useRef(new Set<keyof AppContextValue>());
  const last = useRef<AppContextValue | null>(null);
  const current = useSyncExternalStore(store.subscribe, () => {
    const before = last.current;
    if (before && [...used.current].every((key) => Object.is(before[key], store.value[key]))) return before;
    last.current = store.value;
    return store.value;
  });
  return useMemo(
    () =>
      new Proxy(current, {
        get: (_, key) => {
          used.current.add(key as keyof AppContextValue);
          return store.value[key as keyof AppContextValue];
        },
      }),
    [current, store]
  );
}

/** One fact worked out from the state, like whether this card's song is playing. Must be a plain value. */
export function useAppFact<T extends string | number | boolean>(read: (app: AppContextValue) => T): T {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, () => read(store.value));
}
