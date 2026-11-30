import { useTranslation } from 'react-i18next';
import type { Ad } from '@/api/home';
import { toastError } from '@/components/ui/toast';
import { usePublicBase } from '@/features/account/queries';
import { openExternal, whatsAppChatUrl } from '@/lib/whatsapp';
import { useSession } from '@/state/session';
import { useTree } from '@/state/tree';
import { useAds } from './queries';
import { useSendState } from './sendState';
import { buildShareText } from './shareText';

/** The ad chosen in «رسالة واتساب هتحتوي على» ('' = invite only, unset = first live ad). */
export function useChosenAd(): Ad | null {
  const ads = useAds().data ?? [];
  const adId = useSendState((s) => s.adId);
  if (adId === '') return null;
  return ads.find((a) => a.id === adId) ?? ads[0] ?? null;
}

/** Builds the message text for an ad (or the invite), or null when there is no public link yet. */
export function useShareTextFor() {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone);
  const base = usePublicBase();
  return (ad: Ad | null): string | null => {
    if (!phone || !base) {
      toastError(t('tree.noPublicLink'));
      return null;
    }
    return buildShareText(t, base, phone, ad);
  };
}

/** Opens WhatsApp for one number with the chosen message. The member presses send. */
export function useSendToContact() {
  const chosen = useChosenAd();
  const textFor = useShareTextFor();
  return (phone: string): boolean => {
    const text = textFor(chosen);
    if (!text) return false;
    openExternal(whatsAppChatUrl(phone, text));
    useTree.getState().markWhatsAppSent(phone);
    return true;
  };
}
