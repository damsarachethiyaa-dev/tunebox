import React, { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { TopNav } from './components/TopNav';
import { LeftSidebar } from './components/LeftSidebar';
import { RightSidebar } from './components/RightSidebar';
import { NowPlayingBar } from './components/NowPlayingBar';
import { FullscreenPlayer } from './components/FullscreenPlayer';
import {
  ContextMenuOverlay,
  DetailsModal,
  FloatingMiniplayer,
} from './components/ContextMenuAndModals';
import { AlertWatch } from './components/Alerts';
import { CheckIcon, InfoIcon, WarningIcon } from './components/Icons';
import { HeroSkeleton, RowSkeletons } from './components/Feedback';
import { LyricsPage } from './components/Lyrics';
import { VideoSlot, VideoStage } from './components/VideoStage';
import { MobileTabs } from './components/MobileTabs';
import { Shortcuts } from './components/Shortcuts';
import { useMediaQuery } from './hooks/useMediaQuery';
import { usePresence } from './hooks/usePresence';
import { useStuckImages } from './hooks/useStuckImages';
import { useEscape } from './hooks/useEscape';
import { LIBRARY, PANEL, usePanelSizes } from './hooks/usePanelSizes';
import { ResizeHandle } from './components/ResizeHandle';
import { nextImage } from './data/audius';
import { desktop, useDesktop } from './desktop';
import { fit } from './data/pictures';
import { EMPTY_COVER } from './data/types';
import { HomePage } from './pages/HomePage';

/* Every page but home is its own download, fetched quietly once home is up, so opening one is instant */
const pages = {
  about: () => import('./pages/AboutPage'),
  artist: () => import('./pages/ArtistPage'),
  collection: () => import('./pages/CollectionPage'),
  genre: () => import('./pages/GenrePage'),
  preferences: () => import('./pages/PreferencesPage'),
  profile: () => import('./pages/ProfilePage'),
  search: () => import('./pages/SearchPage'),
  section: () => import('./pages/SectionPage'),
  track: () => import('./pages/TrackPage'),
  news: () => import('./pages/WhatsNewPage'),
};
const arriving: (() => Promise<unknown>)[] = [];
/**
 * Like React's lazy, but a page that is already here is drawn at once: React would show the loading
 * shapes for a third of a second even then.
 */
function page<P extends object>(load: () => Promise<React.ComponentType<P>>): React.FC<P> {
  let Ready: React.ComponentType<P> | null = null;
  const get = () =>
    load().then((component) => {
      Ready = component;
      return { default: component };
    });
  const Later = lazy(get);
  arriving.push(get);
  const Page: React.FC<P> = (props) => {
    // Kept for as long as it is open, so it doesn't start over when the download is done
    const [Now] = useState<React.ElementType>(() => Ready ?? Later);
    return <Now {...props} />;
  };
  return Page;
}
const AboutPage = page(() => pages.about().then((m) => m.AboutPage));
const ArtistPage = page(() => pages.artist().then((m) => m.ArtistPage));
const CollectionPage = page(() => pages.collection().then((m) => m.CollectionPage));
const LikedPage = page(() => pages.collection().then((m) => m.LikedPage));
const OwnPlaylistPage = page(() => pages.collection().then((m) => m.OwnPlaylistPage));
const GenrePage = page(() => pages.genre().then((m) => m.GenrePage));
const PreferencesPage = page(() => pages.preferences().then((m) => m.PreferencesPage));
const ProfilePage = page(() => pages.profile().then((m) => m.ProfilePage));
const SearchPage = page(() => pages.search().then((m) => m.SearchPage));
const SectionPage = page(() => pages.section().then((m) => m.SectionPage));
const TrackPage = page(() => pages.track().then((m) => m.TrackPage));
const WhatsNewPage = page(() => pages.news().then((m) => m.WhatsNewPage));
window.setTimeout(() => arriving.forEach((get) => void get().catch(() => undefined)), 1500);

const PageShape: React.FC = () => (
  <div className="page">
    <HeroSkeleton />
    <div className="entity-body">
      <RowSkeletons count={6} />
    </div>
  </div>
);

const MainContent: React.FC = () => {
  const { route, navIndex, navIsBack, ownPlaylists } = useApp();
  const scrollRef = useRef<HTMLElement>(null);
  const viewKey = `${route.page}:${'id' in route ? route.id : ''}`;

  // New pages open at the top; going back returns to where you were
  const scrollMemory = useRef(new Map<number, number>());
  useLayoutEffect(() => {
    const panel = scrollRef.current;
    if (!panel) return;
    panel.scrollTop = navIsBack ? (scrollMemory.current.get(navIndex) ?? 0) : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the visible page changes
  }, [navIndex, viewKey]);

  const renderRoute = () => {
    switch (route.page) {
      case 'home':
        return <HomePage />;
      case 'search':
        return <SearchPage />;
      case 'liked':
        return <LikedPage />;
      case 'whats-new':
        return <WhatsNewPage />;
      case 'preferences':
        return <PreferencesPage />;
      case 'profile':
        return <ProfilePage />;
      case 'about':
        return <AboutPage />;
      case 'lyrics':
        return <LyricsPage />;
      case 'genre':
        return <GenrePage id={route.id} />;
      case 'track':
        return <TrackPage id={route.id} />;
      case 'artist':
        return <ArtistPage id={route.id} />;
      case 'section':
        return <SectionPage id={route.id} />;
      case 'album':
        return <CollectionPage id={route.id} />;
      case 'playlist': {
        const own = ownPlaylists.find((pl) => pl.id === route.id);
        return own ? <OwnPlaylistPage playlist={own} /> : <CollectionPage id={route.id} />;
      }
    }
  };

  return (
    <main
      className="main-panel"
      ref={scrollRef}
      onScroll={(e) => scrollMemory.current.set(navIndex, e.currentTarget.scrollTop)}
    >
      <div className={`route-view ${navIsBack ? 'back' : ''}`} key={viewKey}>
        <Suspense fallback={<PageShape />}>{renderRoute()}</Suspense>
      </div>
    </main>
  );
};

const Shell: React.FC = () => {
  const { showFullscreen, setShowFullscreen, toast, rightPanelMode, setRightPanelMode, mobileLibraryOpen, setMobileLibraryOpen } =
    useApp();
  useStuckImages();
  const { currentTrack, isPlaying, isLoadingSong } = useApp();
  const isPhone = useMediaQuery('(max-width: 640px)');
  const mini = useDesktop();
  useEscape(showFullscreen, () => setShowFullscreen(false));
  const fullscreen = usePresence(showFullscreen, 240);
  const toastView = usePresence(toast, 180);
  const panelClosed = rightPanelMode === 'hidden';

  const { sidebarMode, setSidebarMode, setLibraryWidth, setPanelWidth } = useApp();
  const sizes = usePanelSizes();
  const resizeLibrary = (width: number) => {
    // Dragged far enough in, the library folds into its strip of covers; dragged back, it opens
    const mode = width < LIBRARY.collapseBelow ? 'collapsed' : 'default';
    if (mode !== sidebarMode) setSidebarMode(mode);
    if (mode === 'default') setLibraryWidth(Math.round(Math.max(LIBRARY.min, Math.min(sizes.libraryLimit, width))));
  };
  const resizePanel = (width: number) =>
    setPanelWidth(Math.round(Math.max(PANEL.min, Math.min(sizes.panelLimit, width))));

  return (
    <div
      className="tunebox-shell"
      // Room to leave at the right: menus and alerts may not cover YouTube's player in the side panel
      style={{ '--beside-video': currentTrack?.source === 'youtube' && !panelClosed && sizes.canResizePanel ? `${sizes.panel + 14}px` : '0px' } as React.CSSProperties}
      onErrorCapture={(e) => {
        // Try the picture's other addresses, then fall back to the TuneBox mark
        const img = e.target;
        if (img instanceof HTMLImageElement && !img.src.endsWith(EMPTY_COVER)) img.src = nextImage(img.src);
      }}
    >
      {mini && !desktop?.phone && (
        <div className="mini-top">
          <span>TuneBox</span>
          <button onClick={() => desktop?.open()}>Open</button>
        </div>
      )}
      <TopNav />
      <div
        className="tunebox-body"
        style={
          {
            '--now-panel-width': sizes.canResizePanel ? `${sizes.panel}px` : undefined,
            '--library-width': sizes.canResizeLibrary ? `${sizes.library}px` : undefined,
          } as React.CSSProperties
        }
      >
        <LeftSidebar />
        {sizes.canResizeLibrary && (
          <ResizeHandle
            label="Resize Your Library"
            side="left"
            width={sizes.isStrip ? LIBRARY.strip : sizes.library}
            min={LIBRARY.strip}
            max={sizes.libraryLimit}
            onResize={resizeLibrary}
            onReset={() => {
              setSidebarMode('default');
              setLibraryWidth(null);
            }}
          />
        )}
        <MainContent />
        {sizes.canResizePanel && (
          <ResizeHandle
            label="Resize now playing panel"
            side="right"
            width={sizes.panel}
            min={PANEL.min}
            max={sizes.panelLimit}
            onResize={resizePanel}
            onReset={() => setPanelWidth(null)}
          />
        )}
        <div className={`now-panel-slot ${panelClosed ? 'closed' : ''}`} inert={panelClosed}>
          <RightSidebar />
        </div>
        {(mobileLibraryOpen || !panelClosed) && (
          <div
            className="drawer-shade"
            onClick={() => {
              setMobileLibraryOpen(false);
              setRightPanelMode('hidden');
            }}
          />
        )}
      </div>
      {/* On a phone a paused video would only take up room */}
      {currentTrack?.source === 'youtube' && (mini || (panelClosed && (!isPhone || isPlaying || isLoadingSong))) && <VideoSlot place="dock" />}
      {mini && currentTrack && currentTrack.source !== 'youtube' && <img className="mini-cover" referrerPolicy="no-referrer" src={fit(currentTrack.artUrl, 384)} alt="" />}
      <NowPlayingBar />
      <MobileTabs />

      <VideoStage />
      <ContextMenuOverlay />
      <DetailsModal />
      <FloatingMiniplayer />
      <Shortcuts />
      <AlertWatch quiet={mini || showFullscreen || (!panelClosed && !sizes.canResizePanel)} />
      {fullscreen.shown && <FullscreenPlayer closing={fullscreen.closing} />}
      {toastView.shown && (
        <div
          className={`tunebox-toast ${toastView.closing ? 'closing' : ''}`}
          key={toastView.shown.text}
          role="status"
          data-kind={toastView.shown.kind}
        >
          <span className="toast-icon">
            {toastView.shown.kind === 'done' ? <CheckIcon size={14} /> : toastView.shown.kind === 'info' ? <InfoIcon size={16} /> : <WarningIcon size={16} />}
          </span>
          {toastView.shown.text}
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <Shell />
  </AppProvider>
);

export default App;
