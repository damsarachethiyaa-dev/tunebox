import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { useApp } from '../context/AppContext';
import { progress } from '../audio/progress';
import { useEscape } from '../hooks/useEscape';
import { usePresence } from '../hooks/usePresence';
import { CloseIcon } from './Icons';

const LIST: [string, string[]][] = [
  ['Play or pause', ['Space']],
  ['Next song', ['Shift', '→']],
  ['Previous song', ['Shift', '←']],
  ['10 seconds on or back', ['→', '←']],
  ['Louder or quieter', ['Shift', '↑', '↓']],
  ['Sound off or on', ['M']],
  ['Search', ['Ctrl', 'K']],
  ['Lyrics', ['L']],
  ['Queue', ['Q']],
  ['Full screen player', ['F']],
  ['Shuffle', ['S']],
  ['Repeat', ['R']],
  ['Save to Liked Songs', ['B']],
  ['This list', ['?']],
];
const STEP_SEC = 10;
const VOLUME_STEP = 0.05;

let isOpen = false;
const listeners = new Set<() => void>();
export const showShortcuts = (open: boolean) => {
  isOpen = open;
  listeners.forEach((notify) => notify());
};
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

/** Listens to the keyboard for the whole app, and shows the list of keys */
export const Shortcuts: React.FC = () => {
  const app = useApp();
  const open = useSyncExternalStore(subscribe, () => isOpen);
  const list = usePresence(open, 180);
  useEscape(open, () => showShortcuts(false));

  const press = useRef<(e: KeyboardEvent) => boolean>(() => false);
  press.current = (e) => {
    const { currentTrack, route } = app;
    const isSearch = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';
    if (isSearch || (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
      app.setShowFullscreen(false);
      const box = document.querySelector<HTMLInputElement>('.search-input');
      box?.focus();
      box?.select();
      return true;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (e.key === '?') {
      showShortcuts(!isOpen);
      return true;
    }
    if (e.key === ' ') {
      app.togglePlay();
      return true;
    }
    if (e.key.toLowerCase() === 'm') {
      app.toggleMute();
      return true;
    }
    if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      app.setVolume(app.volume + (e.key === 'ArrowUp' ? VOLUME_STEP : -VOLUME_STEP));
      return true;
    }
    if (!currentTrack) return false;
    switch (e.key.length === 1 ? e.key.toLowerCase() : e.key) {
      case 'ArrowRight':
        if (e.shiftKey) app.nextTrack();
        else app.seek(progress.get() + STEP_SEC);
        return true;
      case 'ArrowLeft':
        if (e.shiftKey) app.prevTrack();
        else app.seek(progress.get() - STEP_SEC);
        return true;
      case 'l':
        if (route.page === 'lyrics') app.goBack();
        else app.navigate({ page: 'lyrics' });
        return true;
      case 'q':
        app.setRightPanelMode(app.rightPanelMode === 'queue' ? 'now-playing' : 'queue');
        return true;
      case 'f':
        app.setShowFullscreen(!app.showFullscreen);
        return true;
      case 's':
        app.toggleShuffle();
        return true;
      case 'r':
        app.cycleRepeat();
        return true;
      case 'b':
        app.toggleLikeTrack(currentTrack);
        return true;
      default:
        return false;
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = e.target instanceof HTMLElement ? e.target : document.body;
      const isSearch = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      if (e.defaultPrevented || (e.repeat && !e.key.startsWith('Arrow'))) return;
      // Typing, sliders and an open menu keep their own keys
      if (!isSearch && (at.isContentEditable || at.closest('input, textarea, select, [role="slider"], [role="separator"], [role="menu"], [role="radiogroup"]') || document.querySelector('.ctx-menu'))) return;
      // Someone walking through the page with Tab presses the button they are on
      if (e.key === ' ' && at.matches('button:focus-visible, a:focus-visible, [role="button"]:focus-visible')) return;
      if (press.current(e)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!list.shown) return null;
  return (
    <div className={`modal-backdrop ${list.closing ? 'closing' : ''}`} onClick={() => showShortcuts(false)}>
      <div className="credits-modal keys-modal" role="dialog" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
        <div className="credits-modal-header">
          <h2>Keyboard shortcuts</h2>
          <button autoFocus className="lib-icon-btn" aria-label="Close" onClick={() => showShortcuts(false)}>
            <CloseIcon size={16} />
          </button>
        </div>
        <dl>
          {LIST.map(([what, keys]) => (
            <div key={what}>
              <dt>{what}</dt>
              <dd>
                {keys.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
};
