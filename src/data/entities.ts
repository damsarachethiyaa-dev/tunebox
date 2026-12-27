import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { recall, remember } from './disk';
import { isAudiusId, music } from './music';
import type { Artist, Collection, Track } from './types';

/**
 * Songs, artists and playlists seen since the app opened, by ID. Saved things (likes, library,
 * playlists) are only IDs, so components ask here and the missing ones are fetched in batches.
 */
const BATCH = 50;

/** `kind` is what saved ones are filed under; Audius ones never are */
function createStore<T extends { id: string }>(kind: string, fetchByIds: (ids: string[]) => Promise<T[]>) {
  const known = new Map<string, T>();
  /** Asked for and not found: deleted or made private since it was saved */
  const gone = new Set<string>();
  /** Couldn't be reached last time; tried again when next needed */
  const failed = new Set<string>();
  const pending = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();
  let version = 0;

  const changed = () => {
    version++;
    listeners.forEach((notify) => notify());
  };

  const add = (items: T[]) => {
    const fresh = items.filter((item) => known.get(item.id) !== item);
    if (fresh.length === 0) return;
    fresh.forEach((item) => {
      known.set(item.id, item);
      gone.delete(item.id);
    });
    changed();
  };

  const load = async (ids: string[]): Promise<T[]> => {
    const asked = [...new Set(ids)].filter((id) => !known.has(id) && !gone.has(id) && !pending.has(id));
    asked.forEach((id) => {
      const saved = recall<T>(`${kind}:${id}`);
      if (saved) known.set(id, saved);
    });
    const missing = asked.filter((id) => !known.has(id));
    if (missing.length < asked.length) changed();
    for (let i = 0; i < missing.length; i += BATCH) {
      const batch = missing.slice(i, i + BATCH);
      batch.forEach((id) => failed.delete(id));
      const job = fetchByIds(batch)
        .then((items) => {
          items.forEach((item) => {
            known.set(item.id, item);
            if (!isAudiusId(item.id)) remember(`${kind}:${item.id}`, item);
          });
          batch.filter((id) => !known.has(id)).forEach((id) => gone.add(id));
        })
        .catch(() => batch.forEach((id) => failed.add(id)))
        .finally(() => {
          batch.forEach((id) => pending.delete(id));
          changed();
        });
      batch.forEach((id) => pending.set(id, job));
    }
    await Promise.all(ids.map((id) => pending.get(id)));
    return ids.flatMap((id) => known.get(id) ?? []);
  };

  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => {
      listeners.delete(notify);
    };
  };

  /** The items we have so far, in order, loading the rest */
  const useMany = (ids: string[]) => {
    const now = useSyncExternalStore(subscribe, () => version);
    const key = ids.join(',');
    useEffect(() => {
      if (key) void load(key.split(','));
    }, [key]);
    return useMemo(() => {
      const wanted = key ? key.split(',') : [];
      return {
        items: wanted.flatMap((id) => known.get(id) ?? []),
        loading: wanted.some((id) => !known.has(id) && !gone.has(id) && !failed.has(id)),
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` stands for the store's contents
    }, [key, now]);
  };

  return { add, load, useMany, get: (id: string) => known.get(id) };
}

export const trackStore = createStore<Track>('track', music.tracksByIds);
export const artistStore = createStore<Artist>('person', music.artistsByIds);
export const collectionStore = createStore<Collection>('collection', music.collectionsByIds);
