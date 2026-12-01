import type { TFunction } from 'i18next';
const dateTime = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Africa/Cairo',
});
const dateOnly = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Africa/Cairo',
});

/** Cairo time, Western digits (like the rest of the app). */
export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDate = (iso: string) => dateOnly.format(new Date(iso));

/** "59 دقيقة", "2 ساعة", "2 ساعة و 30 دقيقة" (same wording as the server notices). */
export function formatCountdownLength(t: TFunction, minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return t('rewards.countdownLength.minutes', { m });
  if (!m) return t('rewards.countdownLength.hours', { h });
  return t('rewards.countdownLength.both', { h, m });
}
