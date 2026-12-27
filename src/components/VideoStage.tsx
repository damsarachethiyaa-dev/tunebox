import React, { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { video } from '../audio/playback';

/**
 * YouTube requires its player to stay visible, at least 200x200 and with nothing over it.
 * An iframe restarts if it is moved within the page, so there is one, which floats over
 * whichever VideoSlot is showing: full screen first, then the side panel, then the dock.
 */
export const VideoSlot: React.FC<{ place: 'fullscreen' | 'panel' | 'dock' }> = ({ place }) => (
  <div className={`video-slot ${place}`} data-video-slot={place} />
);

const ORDER = ['fullscreen', 'panel', 'dock'];
const MIN_WIDTH = 200;
/**
 * YouTube decides two things by how wide its player is laid out, so that is chosen here and the
 * player is then sized to fill its place; all of it stays visible.
 * Up to 316px it leaves "More videos" out, which it shows only in the first seconds of a song.
 * After that the player is laid out as wide as a Full HD screen, and it sends the 1080p video. It
 * counts layout pixels, so this is the same on phones and other sharp screens.
 */
const CLEAN_WIDTH = 314;
const SHARP_WIDTH = 1920;

function currentSlot(): HTMLElement | null {
  for (const place of ORDER) {
    const slot = document.querySelector<HTMLElement>(`[data-video-slot="${place}"]`);
    if (slot && slot.getBoundingClientRect().width >= MIN_WIDTH && !slot.closest('.closed, .closing')) return slot;
  }
  return null;
}

export const VideoStage: React.FC = () => {
  const { currentTrack, isPlaying, isLoadingSong, settings } = useApp();
  const frame = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const wakeRef = useRef<() => void>(() => undefined);
  const settled = useRef(false);
  const saver = useRef(false);
  saver.current = settings.pictures === 'saver';
  const active = currentTrack?.source === 'youtube';
  // A paused YouTube player fills up with other videos, so it is put away and the cover shown instead
  const isResting = active && !isPlaying && !isLoadingSong;

  useEffect(() => {
    video.attach(holder.current!);
    video.onSettled = (on) => {
      settled.current = on;
      wakeRef.current();
    };
    return () => {
      video.onSettled = null;
    };
  }, []);

  useEffect(() => {
    const stage = frame.current!;
    if (!active) return;
    let last = '';
    let next = 0;
    let still = 0;
    const follow = () => {
      const slot = currentSlot();
      stage.classList.toggle('nowhere', !slot);
      if (slot) {
        const { left, top, width, height } = slot.getBoundingClientRect();
        const layer = slot.dataset.videoSlot === 'fullscreen' ? 310 : slot.closest('.now-panel-slot') ? 66 : 20;
        const place = `${left}|${top}|${width}|${height}|${layer}|${settled.current}|${saver.current}`;
        if (place === last) still++;
        else {
          last = place;
          still = 0;
          Object.assign(stage.style, {
            transform: `translate(${left}px, ${top}px)`,
            width: `${width}px`,
            height: `${height}px`,
            zIndex: String(layer),
          });
          const layout = !settled.current ? CLEAN_WIDTH : saver.current ? width : Math.max(width, SHARP_WIDTH);
          const enlarge = width / layout;
          Object.assign(holder.current!.style, {
            width: `${width / enlarge}px`,
            height: `${height / enlarge}px`,
            transform: `scale(${enlarge})`,
          });
        }
      }
      // Rest once it has stayed put for half a second; measuring every frame forever slows everything
      next = still < 30 ? requestAnimationFrame(follow) : 0;
    };
    const wake = () => {
      still = 0;
      if (!next) next = requestAnimationFrame(follow);
    };
    wakeRef.current = wake;
    wake();
    const events = ['scroll', 'resize', 'transitionend', 'animationend'] as const;
    events.forEach((name) => window.addEventListener(name, wake, { capture: true, passive: true }));
    return () => {
      events.forEach((name) => window.removeEventListener(name, wake, { capture: true }));
      cancelAnimationFrame(next);
    };
  }, [active]);
  // Anything that changes in the app may move the slot
  useEffect(() => wakeRef.current());

  return (
    <div ref={frame} className={`video-stage ${active ? 'active' : ''} ${isResting ? 'resting' : ''}`}>
      <div ref={holder} className="video-holder" />
      {/* Shown before the first play and while paused, in place of the player and never on top of it */}
      {active && (
        <div className="video-poster">
          <img referrerPolicy="no-referrer" src={currentTrack.artUrl} alt="" />
        </div>
      )}
    </div>
  );
};
