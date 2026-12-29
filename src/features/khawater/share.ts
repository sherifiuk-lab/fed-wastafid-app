import { Share } from '@capacitor/share';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { Post } from '@/api/posts';
import { sharePostAward, type ShareApp } from '@/api/pointsSources';
import { toastError } from '@/components/ui/toast';
import { usePublicBase } from '@/features/account/queries';
import { buildPersonalLink } from '@/lib/links';
import { openExternal, whatsAppShareUrl } from '@/lib/whatsapp';
import { useKhawaterPoints } from '@/features/points/sources';
import { useSession } from '@/state/session';
import { patchPost } from './queries';
import { ensureSharePicture } from './sharePicture';

/**
 * My personal link (so a sign-up counts as mine) for the post: …/p/<id>?r=…&v=2. Facebook and
 * WhatsApp read /p/<id> (functions/p/[id].ts) and show the post itself; people go on to it.
 */
export function postShareLink(base: string, phone: string, id: string): string {
  const url = new URL(buildPersonalLink(base, phone));
  url.pathname = `${url.pathname.replace(/\/?$/, '/')}p/${id}`;
  return url.toString();
}

const APPS: Record<string, ShareApp> = {
  'com.whatsapp': 'whatsapp',
  'com.whatsapp.w4b': 'whatsapp',
  'com.facebook.katana': 'facebook',
  'com.facebook.lite': 'facebook',
  'com.facebook.orca': 'messenger',
  'com.facebook.mlite': 'messenger',
  'com.instagram.android': 'instagram',
  'org.telegram.messenger': 'telegram',
};

/** The app picked in Android's share sheet, from its package name; browsers give none. */
export function shareApp(activity: string | undefined): ShareApp {
  return activity ? (APPS[activity] ?? 'other') : 'unknown';
}

/** The start of the words, on one line, for the shared message. */
export function shareSnippet(body: string, max = 100): string {
  const line = body.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max).trimEnd()}…` : line;
}

/**
 * «مشاركة» for a public post: the phone's share sheet (WhatsApp, Facebook…) with the start of
 * the post and its link; WhatsApp where there is no share sheet.
 */
export function useSharePost(): (post: Post) => Promise<void> {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const base = usePublicBase();
  const khawaterPoints = useKhawaterPoints();
  // Sharing a public post counts, and pays, once per post.
  const award = (id: string, app: ShareApp) => {
    void sharePostAward(phone, id, app)
      .then((a) => {
        if (a.shares !== undefined) patchPost(queryClient, { id, shares: a.shares });
        void queryClient.invalidateQueries({ queryKey: ['posts', 'people'] });
        khawaterPoints('post_share', a);
      })
      .catch(() => undefined);
  };
  return async (post) => {
    if (!base || !phone) {
      toastError(t('khawater.share.noLink'));
      return;
    }
    const url = postShareLink(base, phone, post.id);
    // My words-only post: its picture for the preview, while the share sheet is open.
    void ensureSharePicture(phone, post);
    const snippet = shareSnippet(post.body);
    const text = snippet
      ? t('khawater.share.text', { name: post.author.name, snippet })
      : t('khawater.share.photo', { name: post.author.name });
    try {
      if ((await Share.canShare()).value) {
        const done = await Share.share({ title: t('khawater.share.title'), text, url });
        award(post.id, shareApp((done as { activityType?: string } | undefined)?.activityType));
        return;
      }
    } catch (e) {
      // Closed the share sheet: nothing else to do.
      if (e instanceof Error && /cancel|abort/i.test(e.message)) return;
    }
    openExternal(whatsAppShareUrl(`${text}\n${url}`));
    award(post.id, 'whatsapp');
  };
}
