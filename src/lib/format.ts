const numberFormat = new Intl.NumberFormat('en-US');

/** Western digits with grouping, as in the current app. */
export function formatCount(value: number): string {
  return numberFormat.format(value);
}

const compactFormat = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Short count for tight spaces: 999, 1.2k, 15k, 1.3m. */
export function formatCompact(value: number): string {
  return value < 1000 ? String(value) : compactFormat.format(value).toLowerCase();
}

/** First name for friendly copy. */
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

/** First letter for avatar placeholders. */
export function initial(name: string | null | undefined, fallback = 'ف'): string {
  return (name ?? '').trim().charAt(0) || fallback;
}
