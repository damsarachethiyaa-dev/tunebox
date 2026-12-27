import React, { useEffect, useRef, useState } from 'react';
import { sleep, useSleep } from '../audio/sleep';
import { useApp } from '../context/AppContext';
import { usePresence } from '../hooks/usePresence';
import { CheckIcon, MoonFilledIcon, MoonIcon } from './Icons';

const TIMES = [15, 30, 45, 60, 90];

/** Sleep timer: the moon by the player, with its menu */
export const SleepButton: React.FC<{ size?: number }> = ({ size = 18 }) => {
  const { showToast } = useApp();
  const { at, afterSong, minutesLeft } = useSleep();
  const [open, setOpen] = useState(false);
  const menu = usePresence(open, 140);
  const box = useRef<HTMLDivElement>(null);
  const isOn = at !== null || afterSong;
  const label = afterSong ? 'Sleep timer: stops after this song' : at !== null ? `Sleep timer: ${minutesLeft} min left` : 'Sleep timer';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    // Before the full screen player hears it, so Escape closes only this
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const choose = (run: () => void, said: string) => () => {
    run();
    setOpen(false);
    showToast(said, 'done');
  };
  return (
    <div className="sleep" ref={box}>
      <button className={`ctrl-btn sleep-btn ${isOn ? 'active' : ''}`} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {isOn ? <MoonFilledIcon size={size} /> : <MoonIcon size={size} />}
      </button>
      {menu.shown && (
        <div className={`sleep-menu ${menu.closing ? 'closing' : ''}`} role="menu" aria-label="Sleep timer">
          <div className="sleep-head">
            Stop the music
            {at !== null && <span>{minutesLeft} min left</span>}
          </div>
          {TIMES.map((minutes) => (
            <button key={minutes} role="menuitem" className="account-menu-item" onClick={choose(() => sleep.in(minutes), `Music stops in ${minutes} minutes`)}>
              In {minutes} minutes
            </button>
          ))}
          <button role="menuitem" className="account-menu-item" onClick={choose(sleep.afterSong, 'Music stops after this song')}>
            After this song
            {afterSong && <CheckIcon size={14} />}
          </button>
          {isOn && (
            <button role="menuitem" className="account-menu-item sleep-off" onClick={choose(sleep.off, 'Sleep timer is off')}>
              Turn off
            </button>
          )}
        </div>
      )}
    </div>
  );
};
