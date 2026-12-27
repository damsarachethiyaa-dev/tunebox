/** Night, morning, afternoon and evening: people play different music at different times */
export type Part = 0 | 1 | 2 | 3;
export const partOf = (at = Date.now()): Part => {
  const hour = new Date(at).getHours();
  return hour < 5 ? 0 : hour < 12 ? 1 : hour < 17 ? 2 : 3;
};
export const PART_NAMES = ['night', 'morning', 'afternoon', 'evening'] as const;

const ages = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
/** "today", "2 days ago", "3 weeks ago" */
export function timeAgo(iso: string, now = Date.now()): string {
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
  if (Number.isNaN(days)) return '';
  if (days < 1) return 'today';
  if (days < 14) return ages.format(-days, 'day');
  if (days < 60) return ages.format(-Math.round(days / 7), 'week');
  return ages.format(-Math.round(days / 30), 'month');
}
