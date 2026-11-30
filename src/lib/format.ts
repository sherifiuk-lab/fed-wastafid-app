const numberFormat = new Intl.NumberFormat('en-US');

/** Western digits with grouping, as in the current app. */
export function formatCount(value: number): string {
  return numberFormat.format(value);
}

/** First name for friendly copy. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/** First letter for avatar placeholders. */
export function initial(name: string, fallback = 'ف'): string {
  return name.trim().charAt(0) || fallback;
}
