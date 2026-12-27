/** Countries offered for the trending chart */
export const REGIONS = [
  'LK', 'IN', 'US', 'GB', 'AU', 'CA', 'AE', 'BD', 'BR', 'DE', 'ES', 'FR', 'ID', 'IT', 'JP', 'KR', 'MX', 'MY', 'NG',
  'NP', 'NZ', 'PH', 'PK', 'SA', 'SG', 'TH', 'TR', 'VN', 'ZA',
];

const names = new Intl.DisplayNames(['en'], { type: 'region' });
export const regionName = (code: string): string => names.of(code) ?? code;

/** A sensible first guess; it can be changed in Settings */
export function guessRegion(): string {
  if (Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Colombo') return 'LK';
  const fromLanguage = navigator.languages.map((l) => l.split('-')[1]?.toUpperCase()).find((r) => r && REGIONS.includes(r));
  return fromLanguage ?? 'US';
}
