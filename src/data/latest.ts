import { music } from './music';
import type { Track } from './types';

/** The newest songs from the artists followed most recently */
export async function latestFromFollowed(artistIds: string[]): Promise<Track[]> {
  const lists = await Promise.all(artistIds.slice(0, 12).map((id) => music.artistTracks(id, 'date', 6)));
  return lists.flat().sort((a, b) => b.released.localeCompare(a.released)).slice(0, 40);
}
