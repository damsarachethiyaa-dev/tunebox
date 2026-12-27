import { useEffect, useRef, useState } from 'react';
import { useApp } from './context/AppContext';
import { progress } from './audio/progress';
import { playlistInLink, videoInLink, youtube } from './data/youtube';

/** What the Windows or Android app is told, for its buttons outside the page and for what closing it does */
interface Status {
  playing: boolean;
  /** A YouTube video, which has to stay on screen while it plays */
  video: boolean;
  title: string;
  artist: string;
  art: string;
  background: boolean;
}
type Command = 'toggle' | 'next' | 'previous' | 'play' | 'pause' | 'back' | 'saved' | 'not-saved' | `seek:${number}` | `shared:${string}`;
/** Set by desktop/preload.cjs or the Android app's MainActivity; missing in a normal browser */
interface Bridge {
  ready(): void;
  tell(status: Status): void;
  open(): void;
  /* Only in the Android app */
  phone?: boolean;
  time?(now: { at: number; length: number }): void;
  leave?(): void;
  save?(name: string, text: string): void;
  onCommand(run: (command: Command) => void): () => void;
  onMini(run: (mini: boolean) => void): () => void;
}
export const desktop = (window as { tuneboxDesktop?: Bridge }).tuneboxDesktop;

/** Lies over the page and closes before Back leaves it */
const OPEN = '[role="menu"], [role="dialog"], .fullscreen-overlay, .left-sidebar.open';
const TIME_MS = 5000;

/** Keeps the app around the page in step with it. True while its window is the small one. */
export function useDesktop(): boolean {
  const {
    currentTrack, isPlaying, isLoadingSong, settings, togglePlay, nextTrack, prevTrack, seek, setShowFullscreen,
    rightPanelMode, setRightPanelMode, canGoBack, goBack, showToast, navigate, setSearchQuery, playTrack,
  } = useApp();
  const [mini, setMini] = useState(false);
  const [wantsPlay, setWantsPlay] = useState(false);
  const playing = isPlaying || isLoadingSong;
  const title = currentTrack?.title ?? '';
  const artist = currentTrack?.artist ?? '';
  const art = currentTrack?.artUrl ?? '';
  const length = currentTrack?.durationSec ?? 0;
  const video = currentTrack?.source === 'youtube';
  const background = settings.playInBackground;

  const act = useRef<(command: Command) => void>(() => undefined);
  const back = () => {
    const isOpen = [...document.querySelectorAll(OPEN)].some((el) => el.getClientRects().length > 0);
    if (isOpen) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    else if (rightPanelMode !== 'hidden' && window.innerWidth <= 860) setRightPanelMode('hidden');
    else if (canGoBack) goBack();
    else desktop?.leave?.();
  };
  /** Something shared to TuneBox from another app: a YouTube video plays, a playlist opens, anything else is searched for */
  const openShared = async (text: string) => {
    const link = /https?:\/\/\S+/.exec(text)?.[0] ?? '';
    const video = videoInLink(link);
    setSearchQuery(video || playlistInLink(link) ? link : text.replace(link, '').trim() || text);
    navigate({ page: 'search' });
    if (!video) return;
    const [song] = await youtube.tracksByIds([`yt-${video}`]).catch(() => []);
    if (song) playTrack(song, [song], `link:${video}`);
    else showToast("That video can't be played here", 'problem');
  };
  act.current = (command) => {
    if (command === 'back') return back();
    if (command === 'saved') return showToast('Backup saved');
    if (command === 'not-saved') return showToast("The backup couldn't be saved", 'problem');
    if (command.startsWith('shared:')) return void openShared(command.slice(7));
    if (command.startsWith('seek:')) return seek(Number(command.slice(5)));
    if (command === 'next') nextTrack();
    else if (command === 'previous') prevTrack();
    else if (command === 'play') setWantsPlay(true);
    else if (command === 'pause') {
      setWantsPlay(false);
      if (playing) togglePlay();
    }
    else if (currentTrack) togglePlay();
  };

  useEffect(() => {
    if (!desktop) return;
    document.documentElement.classList.toggle('phone-app', Boolean(desktop.phone));
    const stops = [
      desktop.onCommand((command) => act.current(command)),
      desktop.onMini((on) => {
        document.documentElement.classList.toggle('mini-window', on);
        document.documentElement.classList.toggle('floating', on && Boolean(desktop.phone));
        // The phone's floating window is narrower than YouTube allows, so the page is drawn wider and shown smaller
        if (desktop.phone) {
          document.querySelector('meta[name="viewport"]')?.setAttribute('content', on ? 'width=400' : 'width=device-width, initial-scale=1.0, viewport-fit=cover');
        }
        if (on) setShowFullscreen(false);
        setMini(on);
      }),
    ];
    desktop.ready();
    return () => stops.forEach((stop) => stop());
  }, [setShowFullscreen]);
  useEffect(() => desktop?.tell({ playing, video, title, artist, art, background }), [playing, video, title, artist, art, background]);
  // The position on the lock screen: Android counts on by itself, so now and then is enough
  useEffect(() => {
    if (!desktop?.time) return;
    let last = -1;
    let sentAt = 0;
    const send = () => {
      const at = progress.get();
      const isJump = Math.abs(at - last) > 2;
      last = at;
      if (!isJump && Date.now() - sentAt < TIME_MS) return;
      sentAt = Date.now();
      desktop.time!({ at, length });
    };
    send();
    return progress.subscribe(send);
  }, [playing, title, length]);
  // After a crash the page starts again, and its song is there a moment later
  useEffect(() => {
    if (!wantsPlay || !currentTrack) return;
    setWantsPlay(false);
    if (!playing) togglePlay();
  }, [wantsPlay, currentTrack, playing, togglePlay]);
  return mini;
}
