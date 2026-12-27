import { isCatalogId } from '../data/catalog';
import { videosFor } from '../data/match';
import { isYouTubeId } from '../data/youtube';
import { AudioPlayer, type PlayerEvents } from './player';
import { YouTubePlayer } from './youtubePlayer';

/**
 * One set of controls for both kinds of song. Only the side that is playing may report what
 * happens, so stopping one can't look like pausing the other.
 */
const audio = new AudioPlayer();
export const video = new YouTubePlayer();
let usingVideo = false;
let events: PlayerEvents | null = null;
/** A catalogue song and the videos that play it. If one is blocked, the next is tried. */
let wanted: { id: string; videos: string[]; at: number } | null = null;

function playCatalogSong(songId: string, atSec: number) {
  if (wanted?.id === songId && wanted.videos.length > 0) {
    video.play(wanted.videos[0], atSec);
    return;
  }
  const mine = { id: songId, videos: [] as string[], at: atSec };
  wanted = mine;
  video.stop();
  events?.onLoading();
  videosFor(songId).then(
    (videos) => {
      if (wanted !== mine) return;
      mine.videos = videos;
      if (videos.length > 0) video.play(videos[0], atSec);
      else events?.onError();
    },
    () => wanted === mine && events?.onError()
  );
}

export const player = {
  listen(listener: PlayerEvents) {
    events = {
      ...listener,
      onError: () => {
        if (wanted && wanted.videos.length > 1) {
          wanted.videos.shift();
          video.play(wanted.videos[0], wanted.at);
        } else {
          wanted = null;
          listener.onError();
        }
      },
    };
    const all = events;
    const only = (isVideo: boolean): PlayerEvents => {
      const when =
        <A extends unknown[]>(run: (...args: A) => void) =>
        (...args: A) => {
          if (usingVideo === isVideo) run(...args);
        };
      return {
        onTime: when(all.onTime),
        onDuration: when(all.onDuration),
        onPlaying: when(all.onPlaying),
        onPaused: when(all.onPaused),
        onLoading: when(all.onLoading),
        onEnded: when(all.onEnded),
        onError: when(all.onError),
        onBlocked: when(all.onBlocked),
      };
    };
    audio.events = only(false);
    video.events = only(true);
    return () => {
      events = null;
      audio.events = null;
      video.events = null;
    };
  },
  play(songId: string, atSec = 0) {
    const isCatalog = isCatalogId(songId);
    const next = isCatalog || isYouTubeId(songId);
    if (next !== usingVideo) {
      usingVideo = next;
      (next ? audio : video).stop();
    }
    if (isCatalog) {
      playCatalogSong(songId, atSec);
      return;
    }
    wanted = null;
    (next ? video : audio).play(songId, atSec);
  },
  /** Exactly where the sound is right now, read from the player itself */
  now: (): number => (usingVideo ? video : audio).now(),
  pause() {
    // Still looking for the video: don't start it any more
    if (wanted && wanted.videos.length === 0) wanted = null;
    (usingVideo ? video : audio).pause();
  },
  seek: (sec: number) => (usingVideo ? video : audio).seek(sec),
  stop() {
    audio.stop();
    video.stop();
  },
  setVolume(volume: number) {
    audio.setVolume(volume);
    video.setVolume(volume);
  },
  setMuted(muted: boolean) {
    audio.setMuted(muted);
    video.setMuted(muted);
  },
  // YouTube doesn't let other apps change its sound, so these are for Audius songs only
  setEvenVolume: (on: boolean) => audio.setEvenVolume(on),
  setEqBands: (bands: readonly number[]) => audio.setEqBands(bands),
};
