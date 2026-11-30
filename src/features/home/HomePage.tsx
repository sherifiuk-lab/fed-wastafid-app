import { Share } from '@capacitor/share';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Ad } from '@/api/home';
import { toast } from '@/components/ui/toast';
import type { ContactCandidate } from '@/lib/contacts/parse';
import { openExternal, whatsAppShareUrl } from '@/lib/whatsapp';
import { useSession } from '@/state/session';
import { useTree } from '@/state/tree';
import { AdCarousel } from './AdCarousel';
import { ConsentSheet } from './ConsentSheet';
import { DevicePickerSheet } from './DevicePickerSheet';
import { Hero } from './Hero';
import { InviteSection } from './InviteSection';
import { useAds, useShareStats } from './queries';
import { useSendState } from './sendState';
import { TreeSection } from './TreeSection';
import { useAddContacts } from './useAddContacts';
import { useShareTextFor } from './useWhatsAppSend';

/** «الرئيسية» (HANDOFF §3.2). Sections sit on the page separated by hairlines, no cards. */
export function HomePage() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const ads = useAds();
  const stats = useShareStats();
  const textFor = useShareTextFor();
  const addContacts = useAddContacts();
  const [consentList, setConsentList] = useState<ContactCandidate[] | null>(null);

  const requireAccount = () => {
    if (account) return true;
    openAuth();
    return false;
  };

  const sendToTree = (ad: Ad) => {
    if (!requireAccount()) return;
    useSendState.getState().setAd(ad.id);
    useSendState.getState().requestFocusTree();
    toast(
      useTree.getState().contacts.length ? t('home.ads.treeHint') : t('home.ads.treeEmptyHint'),
    );
  };

  const shareStatus = async (ad: Ad) => {
    if (!requireAccount()) return;
    const text = textFor(ad);
    if (!text) return;
    try {
      if ((await Share.canShare()).value) {
        await Share.share({ text });
        return;
      }
    } catch (e) {
      // User closed the share sheet: nothing else to do.
      if (e instanceof Error && /cancel|abort/i.test(e.message)) return;
    }
    openExternal(whatsAppShareUrl(text));
    toast(t('home.ads.statusHint'));
  };

  return (
    <div className="divide-y divide-line pb-24">
      <Hero />
      <section aria-labelledby="ads-title" className="pt-4">
        <h2 id="ads-title" className="mb-3 ps-4 pe-4 text-lg font-bold">
          {t('home.ads.title')}
        </h2>
        {ads.isPending ? (
          <div className="aspect-video animate-pulse bg-chip" />
        ) : (
          <AdCarousel
            ads={ads.data ?? []}
            perAd={stats.data?.perAd ?? {}}
            onSendToTree={sendToTree}
            onShareStatus={(ad) => void shareStatus(ad)}
          />
        )}
      </section>
      {account ? (
        <>
          <TreeSection />
          <InviteSection />
          <ConsentSheet onNative={setConsentList} />
          <DevicePickerSheet
            contacts={consentList}
            onClose={() => {
              setConsentList(null);
            }}
            onAdd={(list) => {
              addContacts(list);
              setConsentList(null);
            }}
          />
        </>
      ) : null}
    </div>
  );
}
