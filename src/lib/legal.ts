/**
 * Privacy policy, terms and account-deletion pages (public/privacy, public/terms,
 * public/delete-account): plain pages on the site, so Google Play and visitors can read them
 * without the app. Inside the Android/iOS app they open on rontab.com.
 */
export type LegalPage = 'privacy' | 'terms' | 'delete-account';

export function legalUrl(page: LegalPage): string {
  const base = (import.meta.env.VITE_PUBLIC_URL ?? '').trim() || '/';
  return `${base.replace(/\/?$/, '/')}${page}/`;
}
