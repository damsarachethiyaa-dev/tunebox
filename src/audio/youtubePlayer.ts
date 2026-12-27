import { videoIdOf } from '../data/youtube';
import type { PlayerEvents } from './player';

/* The parts of YouTube's IFrame Player API used here: developers.google.com/youtube/iframe_api_reference */
interface YTPlayer {
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  /* These two are left out of YouTube's documentation, so they may be missing one day */
  setOption?(module: string, option: string, value: object): void;
  unloadModule?(module: string): void;
}
interface YTApi {
  Player: new (el: HTMLElement, options: object) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const STATE = { unstarted: -1, ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 };
const TICK_MS = 250;
const SILENT_MS = 12000;
const STILL_MS = 1200;
/** YouTube's title and "More videos" have left the picture by then */
const SETTLE_MS = 4000;
const SUBTITLES_MS = 1000;
/** Lets the video appear on screen first: YouTube only allows starting a player that is visible */
const APPEAR_MS = 80;

let api: Promise<YTApi> | null = null;
/** YouTube's script is only fetched once someone plays a YouTube song */
function loadApi(): Promise<YTApi> {
  api ??= new Promise<YTApi>((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      api = null;
      reject(new Error('YouTube is blocked or offline'));
    };
    document.head.append(script);
  });
  return api;
}

/** Plays songs in YouTube's own player, which VideoStage keeps on screen */
export class YouTubePlayer {
  events: PlayerEvents | null = null;
  private stage: HTMLElement | null = null;
  private yt: Promise<YTPlayer> | null = null;
  private ready: YTPlayer | null = null;
  private songId: string | null = null;
  private volume = 70;
  private muted = false;
  /** Off after a pause, also one that comes while the video is still loading */
  private isWanted = false;
  private ticker = 0;
  private watchdog = 0;

  /**
   * While the song itself runs, the video is only for watching; TuneBox's own buttons are in the player bar.
   * During an ad the song's time stands still, and then YouTube's buttons work, so it can be skipped.
   */
  private lastTime = -1;
  private stillSince = 0;
  private watchOnly(on: boolean) {
    this.stage?.classList.toggle('watch-only', on);
  }
  private checkRunning(time: number) {
    const now = Date.now();
    if (time !== this.lastTime) {
      this.lastTime = time;
      this.stillSince = now;
      this.watchOnly(true);
    } else if (now - this.stillSince > STILL_MS) this.watchOnly(false);
  }

  /** Told when a song has been running long enough for the picture to be only the video, and when that ends */
  onSettled: ((settled: boolean) => void) | null = null;
  private settled = false;
  private runningSince = 0;
  private settle(on: boolean) {
    if (on === this.settled) return;
    this.settled = on;
    this.onSettled?.(on);
  }

  /** TuneBox shows the lyrics itself. YouTube turns its subtitles on again after a jump, so this is repeated. */
  private subtitlesAt = 0;
  private hideSubtitles() {
    this.subtitlesAt = Date.now();
    this.ready?.setOption?.('captions', 'track', {});
    this.ready?.unloadModule?.('captions');
  }

  attach(stage: HTMLElement) {
    this.stage = stage;
  }

  private create(): Promise<YTPlayer> {
    this.yt ??= loadApi().then(
      (YT) =>
        new Promise<YTPlayer>((resolve) => {
          const spot = document.createElement('div');
          this.stage!.replaceChildren(spot);
          const player: YTPlayer = new YT.Player(spot, {
            host: 'https://www.youtube-nocookie.com',
            width: '100%',
            height: '100%',
            // TuneBox has its own controls, so YouTube's bar and its row of other videos stay off
            playerVars: { playsinline: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, rel: 0, origin: window.location.origin },
            events: {
              onReady: () => {
                this.ready = player;
                this.applyVolume();
                resolve(player);
              },
              onStateChange: (e: { data: number }) => this.onState(e.data),
              // The subtitles are ready to be shown, so they can be turned off
              onApiChange: () => this.hideSubtitles(),
              onError: () => this.fail(),
            },
          });
        })
    );
    this.yt.catch(() => {
      this.yt = null;
    });
    return this.yt;
  }

  play(songId: string, atSec = 0) {
    this.isWanted = true;
    if (songId === this.songId && this.ready) {
      this.ready.playVideo();
      return;
    }
    this.songId = songId;
    this.settle(false);
    this.events?.onLoading();
    window.clearTimeout(this.watchdog);
    this.create().then(
      (player) => {
        window.setTimeout(() => {
          if (this.songId !== songId) return;
          if (!this.isWanted) {
            // Nothing is loaded yet, so the next play starts from the beginning
            this.songId = null;
            return;
          }
          player.loadVideoById({ videoId: videoIdOf(songId), startSeconds: atSec });
          this.watchdog = window.setTimeout(() => {
            // Never got going: either the browser wants a click first, or YouTube isn't answering
            const state = player.getPlayerState();
            if (state === STATE.unstarted || state === STATE.cued) this.events?.onBlocked();
            else if (state === STATE.buffering) this.fail();
          }, SILENT_MS);
        }, APPEAR_MS);
      },
      () => this.fail()
    );
  }

  private onState(state: number) {
    window.clearInterval(this.ticker);
    if (!this.isWanted && (state === STATE.playing || state === STATE.buffering)) {
      this.ready?.pauseVideo();
      return;
    }
    if (state !== STATE.playing) this.watchOnly(false);
    if (state === STATE.paused || state === STATE.ended) this.settle(false);
    if (state === STATE.playing) {
      if (!this.settled) this.runningSince = Date.now();
      this.hideSubtitles();
    }
    if (!this.songId) return;
    if (state === STATE.playing) {
      window.clearTimeout(this.watchdog);
      this.events?.onPlaying();
      this.events?.onDuration(this.ready?.getDuration() ?? 0);
      this.ticker = window.setInterval(() => {
        const time = this.ready?.getCurrentTime() ?? 0;
        this.checkRunning(time);
        if (Date.now() - this.runningSince > SETTLE_MS) this.settle(true);
        if (Date.now() - this.subtitlesAt > SUBTITLES_MS) this.hideSubtitles();
        this.events?.onTime(time);
      }, TICK_MS);
    } else if (state === STATE.paused) {
      this.events?.onPaused();
    } else if (state === STATE.buffering) {
      this.events?.onLoading();
    } else if (state === STATE.ended) {
      this.events?.onEnded();
    }
  }

  private fail() {
    window.clearTimeout(this.watchdog);
    if (!this.songId) return;
    this.songId = null;
    this.events?.onError();
  }

  pause() {
    this.isWanted = false;
    window.clearTimeout(this.watchdog);
    this.ready?.pauseVideo();
  }

  /** Clears the video, for when an Audius song takes over */
  stop() {
    window.clearTimeout(this.watchdog);
    window.clearInterval(this.ticker);
    this.isWanted = false;
    this.songId = null;
    this.ready?.stopVideo();
  }

  /** YouTube works this out to a few thousandths of a second between its own updates */
  now(): number {
    return this.songId ? (this.ready?.getCurrentTime() ?? 0) : 0;
  }

  seek(sec: number) {
    // YouTube shows its title and other videos again for a moment after a jump
    this.settle(false);
    this.runningSince = Date.now();
    this.ready?.seekTo(sec, true);
  }

  setVolume(volume: number) {
    this.volume = Math.round(Math.max(0, Math.min(1, volume)) * 100);
    this.applyVolume();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.applyVolume();
  }

  private applyVolume() {
    if (!this.ready) return;
    this.ready.setVolume(this.volume);
    if (this.muted) this.ready.mute();
    else this.ready.unMute();
  }
}
