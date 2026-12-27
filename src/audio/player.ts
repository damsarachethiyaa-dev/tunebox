import { streamUrl } from '../data/audius';

export const EQ_FREQUENCIES = [60, 150, 400, 1000, 2400, 15000] as const;

export interface PlayerEvents {
  onTime: (seconds: number) => void;
  /** The real length, for songs whose length wasn't known beforehand */
  onDuration: (seconds: number) => void;
  onPlaying: () => void;
  onPaused: () => void;
  onLoading: () => void;
  onEnded: () => void;
  onError: () => void;
  /** The browser wants a click before it plays sound */
  onBlocked: () => void;
}

/** A server that sends nothing at all for this long is treated as down */
const SILENT_MS = 12000;
const RETRIES = 1;

/**
 * Plays songs with a normal <audio> element. The sound is only routed through Web Audio once
 * the equalizer or volume evening is switched on: a plain element keeps playing on a phone with
 * the screen locked, while a routed one may be paused by the phone.
 */
export class AudioPlayer {
  events: PlayerEvents | null = null;
  private readonly el: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private filters: BiquadFilterNode[] = [];
  private compressor: DynamicsCompressorNode | null = null;
  private bands: readonly number[] = [0, 0, 0, 0, 0, 0];
  private evenVolume = false;
  private songId: string | null = null;
  private startAt = 0;
  private retries = 0;
  private watchdog = 0;

  constructor() {
    this.el = new Audio();
    // Needed for the equalizer to be allowed to touch the sound
    this.el.crossOrigin = 'anonymous';
    this.el.preload = 'auto';

    this.el.addEventListener('loadedmetadata', () => {
      window.clearTimeout(this.watchdog);
      if (this.startAt > 0) this.el.currentTime = this.startAt;
      this.startAt = 0;
    });
    this.el.addEventListener('timeupdate', () => this.events?.onTime(this.el.currentTime));
    this.el.addEventListener('playing', () => this.events?.onPlaying());
    this.el.addEventListener('waiting', () => this.events?.onLoading());
    this.el.addEventListener('ended', () => this.events?.onEnded());
    this.el.addEventListener('pause', () => {
      if (!this.el.ended) this.events?.onPaused();
    });
    this.el.addEventListener('error', () => {
      if (this.songId) this.failed();
    });
  }

  play(songId: string, atSec = 0) {
    if (songId !== this.songId) {
      this.songId = songId;
      this.startAt = atSec;
      this.retries = 0;
      this.load();
    }
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    this.begin();
  }

  private begin() {
    this.el.play().catch((error: DOMException) => {
      // AbortError only means another song was chosen before this one started
      if (error.name === 'NotAllowedError') this.events?.onBlocked();
    });
  }

  private load() {
    if (!this.songId) return;
    this.el.src = streamUrl(this.songId, this.retries);
    this.events?.onLoading();
    window.clearTimeout(this.watchdog);
    this.watchdog = window.setTimeout(() => this.failed(), SILENT_MS);
  }

  /** Try once more, then report it */
  private failed() {
    window.clearTimeout(this.watchdog);
    if (this.retries < RETRIES) {
      this.retries++;
      this.load();
      this.begin();
    } else {
      this.songId = null;
      this.events?.onError();
    }
  }

  pause() {
    this.el.pause();
  }

  stop() {
    window.clearTimeout(this.watchdog);
    this.songId = null;
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
  }

  now(): number {
    return this.el.currentTime;
  }

  seek(sec: number) {
    if (this.el.readyState >= 1) this.el.currentTime = sec;
    else this.startAt = sec;
  }

  setVolume(volume: number) {
    // Ears hear loudness on a curve, so a straight slider would feel bunched up at the bottom
    this.el.volume = Math.max(0, Math.min(1, volume)) ** 1.6;
  }

  setMuted(muted: boolean) {
    this.el.muted = muted;
  }

  setEqBands(bands: readonly number[]) {
    this.bands = bands;
    if (bands.some((gain) => gain !== 0)) this.route();
    this.applyEffects();
  }

  setEvenVolume(on: boolean) {
    this.evenVolume = on;
    if (on) this.route();
    this.applyEffects();
  }

  /** Song -> six equalizer bands -> compressor -> speakers. Can't be undone, only set to neutral. */
  private route() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.filters = EQ_FREQUENCIES.map((frequency, i) => {
      const filter = this.ctx!.createBiquadFilter();
      filter.type = i === 0 ? 'lowshelf' : i === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = frequency;
      filter.Q.value = 1.1;
      return filter;
    });
    this.compressor = this.ctx.createDynamicsCompressor();
    let last: AudioNode = this.ctx.createMediaElementSource(this.el);
    for (const node of [...this.filters, this.compressor]) {
      last.connect(node);
      last = node;
    }
    last.connect(this.ctx.destination);
    if (!this.el.paused) void this.ctx.resume();
  }

  private applyEffects() {
    if (!this.ctx || !this.compressor) return;
    const now = this.ctx.currentTime;
    this.filters.forEach((filter, i) => filter.gain.setTargetAtTime(this.bands[i] ?? 0, now, 0.03));
    this.compressor.threshold.setTargetAtTime(this.evenVolume ? -24 : 0, now, 0.05);
    this.compressor.ratio.setTargetAtTime(this.evenVolume ? 4 : 1, now, 0.05);
  }
}
