import { Share } from '@capacitor/share';
import { useTranslation } from 'react-i18next';
import { sharedLive } from '@/api/live';
import { toastError } from '@/components/ui/toast';
import { usePublicBase } from '@/features/account/queries';
import { buildPersonalLink } from '@/lib/links';
import { openExternal, whatsAppShareUrl } from '@/lib/whatsapp';
import { useSession } from '@/state/session';

/** My personal link to a broadcast: …/l/<id>?r=…&v=2 (functions/l/[id].ts shows who is live). */
export function liveShareLink(base: string, phone: string, id: string): string {
  const url = new URL(buildPersonalLink(base, phone));
  url.pathname = `${url.pathname.replace(/\/?$/, '/')}l/${id}`;
  return url.toString();
}

/** «شارك البث»: the phone's share sheet, or WhatsApp where there is none. */
export function useShareLive() {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const base = usePublicBase();
  return async ({ id, title, name }: { id: string; title: string; name: string }) => {
    if (!base || !phone) {
      toastError(t('khawater.share.noLink'));
      return;
    }
    const url = liveShareLink(base, phone, id);
    const text = title ? t('live.shareTitled', { name, title }) : t('live.shareText', { name });
    try {
      if ((await Share.canShare()).value) {
        await Share.share({ title: t('live.label'), text, url });
        void sharedLive(phone, id).catch(() => undefined);
        return;
      }
    } catch (e) {
      // Closed the share sheet: nothing else to do.
      if (e instanceof Error && /cancel|abort/i.test(e.message)) return;
    }
    void sharedLive(phone, id).catch(() => undefined);
    openExternal(whatsAppShareUrl(`${text}\n${url}`));
  };
}
