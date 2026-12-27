/** Only letters and numbers, without accents, for comparing names */
export const nameKey = (s: string): string =>
  s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}\p{Mc}]/gu, '');

/** "Shreya Ghoshal Official" is Shreya Ghoshal */
export const withoutOfficial = (name: string): string => name.replace(/\s+official(\s+channel)?$/i, '');

/** The song's name without guests, versions and other extras */
export const plainTitle = (title: string): string =>
  title.replace(/(?<=\S)\s*[([|].*$/, '').replace(/\s(ft|feat|featuring)\b.*$/i, '').trim() || title;

const pairsIn = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
/** How much of `part` is in `whole`, 0 to 1, forgiving spelling: Sinhala and Hindi titles are written many ways */
export function likeness(part: string, whole: string): number {
  if (whole.includes(part)) return 1;
  const [a, b] = [pairsIn(part), pairsIn(whole)];
  return a.size === 0 ? 0 : [...a].filter((pair) => b.has(pair)).length / a.size;
}

/** Other versions of a song, which only belong first when asked for */
export const VERSION_WORDS = /\b(live|cover|karaoke|remix|slowed|reverb|instrumental|sped|nightcore|reaction|8d|mashup|tutorial|acoustic|clean|workout|edit|lullaby|tribute)\b/gi;

/** "Akon featuring Eminem" is by Akon */
export const mainArtist = (artist: string): string => artist.split(/\s*(?:,|&|\bfeat(?:uring|\.)?|\bft\.?|\bx\b)\s*/i)[0].trim() || artist;

/** The same for every upload of a song by the same artist */
export const songKey = (song: { title: string; artist: string }): string => {
  const plain = plainTitle(song.title);
  return `${nameKey(song.artist)}|${nameKey(plain) || nameKey(song.title)}`;
};

/** "Love The Way You Lie ft. Rihanna" gives ["Rihanna"] */
export function guestsIn(title: string): string[] {
  const after = /\b(?:ft|feat|featuring)\b\.?\s+([^()[\]|]+)/i.exec(title)?.[1].split(/\s[-–—]\s/)[0];
  if (!after) return [];
  return after
    .split(/\s*(?:,|&|\/|\band\b|\bx\b)\s*/i)
    .map((name) => name.replace(/^@/, '').trim())
    .filter((name) => name.length >= 2 && name.length <= 30);
}

const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Sinhala}/u, 'si'],
  [/\p{Script=Tamil}/u, 'ta'],
  [/\p{Script=Devanagari}/u, 'hi'],
  [/\p{Script=Hangul}/u, 'ko'],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'ja'],
  [/\p{Script=Arabic}/u, 'ar'],
  [/\p{Script=Cyrillic}/u, 'ru'],
];
/** The language a title is written in, when its letters give it away */
export const languageOf = (title: string): string => SCRIPTS.find(([letters]) => letters.test(title))?.[1] ?? '';

/** Where charts are likely to have songs in a language */
export const LANGUAGE_REGION: Record<string, string> = {
  si: 'LK', ta: 'IN', hi: 'IN', pa: 'IN', te: 'IN', ml: 'IN', en: 'US', es: 'MX', ko: 'KR', ja: 'JP', pt: 'BR', fr: 'FR', de: 'DE',
};
export const languageName = (code: string): string => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
};
