import { useSyncExternalStore } from 'react';
import { progress } from './progress';

/** Stops the music after a while, for falling asleep to */
export interface Sleep {
  /** When it stops, or null */
  at: number | null;
  /** Stops when the song that is playing ends */
  afterSong: boolean;
  minutesLeft: number;
}
const OFF: Sleep = { at: null, afterSong: false, minutesLeft: 0 };
/** The last part gets quieter bit by bit */
const FADE_MS = 12_000;

let state = OFF;
let timer = 0;
const listeners = new Set<() => void>();
const change = (next: Sleep) => {
  state = next;
  listeners.forEach((notify) => notify());
};
let player: { stop: () => void; fade: (part: number) => void } | null = null;

function check() {
  if (state.at === null) return;
  const left = state.at - Date.now();
  if (left <= 0) {
    player?.stop();
    sleep.off();
    return;
  }
  if (left < FADE_MS) player?.fade(left / FADE_MS);
  const minutesLeft = Math.ceil(left / 60_000);
  if (minutesLeft !== state.minutesLeft) change({ ...state, minutesLeft });
}
// A page in the background gets few timer ticks, but the song's own clock keeps running
progress.subscribe(check);

export const sleep = {
  /** The player says how to stop and how to get quieter */
  connect(to: typeof player) {
    player = to;
  },
  in(minutes: number) {
    window.clearInterval(timer);
    player?.fade(1);
    timer = window.setInterval(check, 1000);
    change({ at: Date.now() + minutes * 60_000, afterSong: false, minutesLeft: minutes });
  },
  afterSong() {
    window.clearInterval(timer);
    player?.fade(1);
    change({ ...OFF, afterSong: true });
  },
  off() {
    window.clearInterval(timer);
    player?.fade(1);
    if (state !== OFF) change(OFF);
  },
  /** Asked when a song ends. True once, when the music should stop there. */
  stopsHere(): boolean {
    if (!state.afterSong) return false;
    sleep.off();
    return true;
  },
};
export const useSleep = (): Sleep =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    () => state
  );
