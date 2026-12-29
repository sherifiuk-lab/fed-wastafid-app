/** Colour per source of points (the label comes from i18n `points.reasons.<key>`). */
export const REASON_COLOR = {
  welcome: '#008069',
  referral: '#25D366',
  link_open: '#0A84FF',
  presence: '#7C4DFF',
  checkin: '#00A884',
  birthday: '#F2B100',
  birthday_gift: '#E8A400',
  contacts: '#FF7A45',
  share: '#13C2C2',
  post: '#EB2F96',
  comment: '#2F54EB',
  post_share: '#FA8C16',
  live_like: '#D6002B',
  live_watch: '#A8071A',
  draw_join: '#D84343',
  draw_refund: '#52C41A',
  coupon: '#C2410C',
  reward: '#9254DE',
  admin: '#595959',
  cashout: '#B8860B',
  other: '#8C8C8C',
} as const;

export type ReasonKey = keyof typeof REASON_COLOR;

export const KNOWN_REASONS = Object.keys(REASON_COLOR) as ReasonKey[];

export const reasonKey = (r: string): ReasonKey =>
  (KNOWN_REASONS as string[]).includes(r) ? (r as ReasonKey) : 'other';

/** «النهارده» / «امبارح» / a date, in Cairo time. */
export function dayLabel(iso: string, now: Date, labels: { today: string; yesterday: string }) {
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); /* YYYY-MM-DD */
  const day = fmt(new Date(iso));
  if (day === fmt(now)) return labels.today;
  if (day === fmt(new Date(now.getTime() - 86_400_000))) return labels.yesterday;
  return new Date(iso).toLocaleDateString('ar-EG', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}
