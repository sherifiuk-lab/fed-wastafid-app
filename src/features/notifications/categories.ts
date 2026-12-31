/** Look of each notification category (the server decides the category). */
export const CATEGORY_LOOK: Record<string, { icon: string; bg: string }> = {
  follows: { icon: '👤', bg: '#d9f3ea' },
  posts: { icon: '💬', bg: '#ede7ff' },
  draws: { icon: '🎁', bg: '#ffe3d6' },
  points: { icon: '⭐', bg: '#fff3cc' },
  offers: { icon: '🏷️', bg: '#dbeafe' },
  birthday: { icon: '🎂', bg: '#fde2ec' },
  system: { icon: '📣', bg: '#eceff1' },
};

const KIND_ICON: Record<string, string> = {
  draw_join: '🎟️',
  draw_countdown: '⏳',
  draw_win: '🏆',
  draw_result: '🎡',
  draw_refund: '↩️',
  ad_new: '📢',
};

export const iconOf = (kind: string, category: string) =>
  KIND_ICON[kind] ?? CATEGORY_LOOK[category]?.icon ?? '🔔';

export type DayGroup = 'today' | 'yesterday' | 'week' | 'older';

const cairoDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

/** «النهارده» / «امبارح» / «الأسبوع ده» / «قبل كده», in Cairo time. */
export function dayGroup(iso: string, now = new Date()): DayGroup {
  const day = cairoDay(new Date(iso));
  if (day === cairoDay(now)) return 'today';
  if (day === cairoDay(new Date(now.getTime() - 86_400_000))) return 'yesterday';
  return now.getTime() - Date.parse(iso) < 7 * 86_400_000 ? 'week' : 'older';
}

/** 23:00 ⇄ 1380 minutes after midnight. */
export const hhmm = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** 19 ⇄ «7:00 م». */
export const hour12 = (h: number) => `${String(h % 12 || 12)}:00 ${h < 12 ? 'ص' : 'م'}`;
