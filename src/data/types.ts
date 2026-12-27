export type Source = 'audius' | 'youtube';

export interface Track {
  id: string;
  source: Source;
  title: string;
  artist: string;
  artistId: string;
  coverUrl: string;
  thumbUrl: string;
  /** The biggest version there is */
  artUrl: string;
  /** The picture is a video still, not a square cover */
  wide: boolean;
  album?: string;
  albumId?: string;
  explicit?: boolean;
  /** Uploaded as the plain recording, without a video's extra scenes */
  isAudio?: boolean;
  durationSec: number;
  durationStr: string;
  genre: string;
  /** Every style it counts as, for working out taste */
  genres: string[];
  /** Two letters, or '' when unknown */
  language: string;
  mood: string;
  plays: number;
  likes: number;
  /** ISO date, or '' when unknown */
  released: string;
  description: string;
  license: string;
  copyright: string;
  bpm: number | null;
  musicalKey: string;
  /** The song's own page where it was published */
  link: string;
}

export interface Artist {
  id: string;
  source: Source;
  name: string;
  handle: string;
  imageUrl: string;
  bannerUrl: string;
  followers: number;
  trackCount: number;
  verified: boolean;
  genres: string[];
  bio: string;
  location: string;
  link: string;
}

/** A playlist on Audius, or an album from there or the catalogue */
export interface Collection {
  id: string;
  kind: 'playlist' | 'album';
  title: string;
  description: string;
  creator: string;
  creatorId: string;
  coverUrl: string;
  thumbUrl: string;
  trackIds: string[];
  trackCount: number;
  likes: number;
  released: string;
  link: string;
}

/** A playlist made in TuneBox. Lives on this device only. */
export interface OwnPlaylist {
  id: string;
  title: string;
  trackIds: string[];
}

export type EntityKind = 'artist' | 'playlist' | 'album';

export interface LibraryEntry {
  id: string;
  kind: EntityKind;
  addedAt: number;
}

export const sourceName = (source: Source): string => (source === 'youtube' ? 'YouTube' : 'Audius');

export const EMPTY_COVER = new URL('favicon.svg', document.baseURI).href;

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`;
}

/** "8 songs, 1 hr 13 min" */
export function songCount(tracks: Track[]): string {
  const label = `${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}`;
  const minutes = Math.round(tracks.reduce((sum, t) => sum + t.durationSec, 0) / 60);
  if (minutes === 0) return label;
  const hours = Math.floor(minutes / 60);
  return `${label}, ${hours > 0 ? `${hours} hr ` : ''}${minutes % 60} min`;
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const formatCount = (n: number): string => compact.format(n);

const dates = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
export function formatDate(iso: string): string {
  const date = new Date(iso);
  return iso && !Number.isNaN(date.getTime()) ? dates.format(date) : '';
}
