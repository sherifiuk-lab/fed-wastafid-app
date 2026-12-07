export const MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Day and month must exist (29 February is fine); a given year must be real and fit the date. */
export function isValidBirthday(
  day: number,
  month: number,
  year: number | null,
  thisYear: number,
): boolean {
  if (!Number.isInteger(day) || !Number.isInteger(month) || month < 1 || month > 12) return false;
  if (day < 1 || day > (DAYS_IN_MONTH[month - 1] ?? 0)) return false;
  if (year === null) return true;
  if (!Number.isInteger(year) || year < 1900 || year > thisYear) return false;
  return !(month === 2 && day === 29 && !isLeap(year));
}

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? '';
}
