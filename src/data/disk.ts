/**
 * Answers from YouTube, Apple, Deezer and Wikipedia, kept on this device for a few hours or days so
 * the app opens with everything in place, and one person's visit doesn't use up the daily allowance.
 * Nothing from Audius goes in here: its terms allow that only while the app is open.
 */
const DB = 'tunebox';
const STORE = 'answers';
/** One higher whenever what is kept changes shape: old answers are then asked for again */
const VERSION = 2;
const HOUR = 3_600_000;
const MOST = 1500;

interface Answer {
  data: unknown;
  at: number;
}
/** How long each kind of answer stays good, by the start of its key */
const KEEP: [RegExp, number][] = [
  [/^yt-trending:/, 3 * HOUR],
  [/^(artist-popular|artist-latest|artist-related|artist):yt-/, 12 * HOUR],
  [/^(track|person):/, 12 * HOUR],
  [/^top-albums:/, 12 * HOUR],
  [/^yt-artist:/, 24 * HOUR],
  [/^(catalog-|photos:yt-|bio:|deezer-|credits:|lyrics:)/, 7 * 24 * HOUR],
];
const keepFor = (key: string) => KEEP.find(([start]) => start.test(key))?.[1] ?? 0;

const memory = new Map<string, Answer>();
let db: IDBDatabase | null = null;

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Storage failed'));
  });

async function open(): Promise<void> {
  const request = indexedDB.open(DB, VERSION);
  request.onupgradeneeded = () => {
    if (request.result.objectStoreNames.contains(STORE)) request.result.deleteObjectStore(STORE);
    request.result.createObjectStore(STORE);
  };
  db = await done(request);
  const store = db.transaction(STORE).objectStore(STORE);
  const [keys, answers] = await Promise.all([done(store.getAllKeys()), done(store.getAll() as IDBRequest<Answer[]>)]);
  const now = Date.now();
  const old: IDBValidKey[] = [];
  keys.forEach((key, i) => {
    const answer = answers[i];
    if (typeof key === 'string' && answer && now - answer.at < keepFor(key)) memory.set(key, answer);
    else old.push(key);
  });
  const extra = [...memory].sort(([, a], [, b]) => a.at - b.at).slice(0, Math.max(0, memory.size - MOST)).map(([key]) => key);
  extra.forEach((key) => memory.delete(key));
  if (old.length + extra.length > 0) {
    const cleaning = db.transaction(STORE, 'readwrite').objectStore(STORE);
    [...old, ...extra].forEach((key) => cleaning.delete(key));
  }
}
/** Settles once saved answers can be used, or right away if the browser doesn't allow saving */
export const diskReady: Promise<void> = 'indexedDB' in window ? open().catch(() => undefined) : Promise.resolve();

/** `undefined` when there is none; `null` can be a real answer */
export function recall<T>(key: string): T | undefined {
  const answer = memory.get(key);
  return answer && Date.now() - answer.at < keepFor(key) ? (answer.data as T) : undefined;
}

const waiting = new Map<string, Answer>();
let timer = 0;
export function remember(key: string, data: unknown): void {
  if (data === undefined || keepFor(key) === 0 || memory.get(key)?.data === data) return;
  const answer = { data, at: Date.now() };
  waiting.set(key, answer);
  timer ||= window.setTimeout(save, 800);
}
/** Later and together, so saving never holds up what someone is doing */
function save() {
  timer = 0;
  if (!db) return waiting.clear();
  const store = db.transaction(STORE, 'readwrite').objectStore(STORE);
  for (const [key, answer] of waiting) {
    if (JSON.stringify(answer.data)?.includes('"source":"audius"')) continue;
    memory.set(key, answer);
    try {
      store.put(answer, key);
    } catch {
      // Can't be stored as it is; asked for again next time
    }
  }
  waiting.clear();
}

export function forgetAnswers(): void {
  memory.clear();
  waiting.clear();
  db?.close();
  db = null;
  indexedDB.deleteDatabase(DB);
}
