import { Share } from '@capacitor/share';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { useAds, useAdViews, useShareStats } from './queries';
import { useRoles } from '@/features/advertiser/roles';
import { useAdvertiserSheets } from '@/features/advertiser/sheetsStore';
import { formatCount } from '@/lib/format';
import { adsForGovernorate, adTabs, inTab, orderForTab } from './adOrder';
import { AdTabs } from './AdTabs';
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
  const views = useAdViews();
  const stats = useShareStats();
  const roles = useRoles();
  const openSheet = useAdvertiserSheets((s) => s.open);
  const textFor = useShareTextFor();
  const addContacts = useAddContacts();
  const [consentList, setConsentList] = useState<ContactCandidate[] | null>(null);

  // Ads for this member's governorate, and the chosen tab's ads first (see AdTabs).
  const now = ads.dataUpdatedAt;
  const mine = useMemo(
    () => adsForGovernorate(ads.data ?? [], account?.governorate ?? ''),
    [ads.data, account?.governorate],
  );
  const tabs = useMemo(() => adTabs(mine, now, t('home.ads.newTab')), [mine, now, t]);
  const [view, setView] = useState<{
    tab: string | null;
    startId?: string | undefined;
    key: number;
  }>({
    tab: null,
    key: 0,
  });
  const tab = view.tab && tabs.some((x) => x.id === view.tab) ? view.tab : null;
  const tabSize = tabs.find((x) => x.id === tab)?.count ?? 0;
  const ordered = useMemo(() => orderForTab(mine, tab, now), [mine, tab, now]);
  const visited = useRef(new Set<string>());
  const currentId = useRef<string | undefined>(undefined);
  const lastTouch = useRef(0);
  const backToUsual = useCallback((startId?: string) => {
    setView((v) => (v.tab ? { tab: null, startId, key: v.key + 1 } : v));
  }, []);
  const chooseTab = (id: string) => {
    visited.current = new Set();
    lastTouch.current = Date.now();
    setView((v) => ({ tab: v.tab === id ? null : id, key: v.key + 1 }));
  };
  // Back to the usual order once every ad of the tab was seen, or the strip left them.
  const onCurrentChange = (ad: Ad) => {
    currentId.current = ad.id;
    if (!tab) return;
    if (!inTab(ad, tab, now) || (visited.current.has(ad.id) && visited.current.size >= tabSize)) {
      backToUsual(ad.id);
      return;
    }
    visited.current.add(ad.id);
  };
  // …and after a minute without touching the ads.
  useEffect(() => {
    if (!tab) return;
    const timer = window.setInterval(() => {
      if (Date.now() - lastTouch.current >= 60_000) backToUsual(currentId.current);
    }, 5_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [tab, backToUsual]);
  const publish = () => {
    if (!requireAccount()) return;
    openSheet(roles.advertiser ? 'ad' : 'request');
  };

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
      <section
        aria-labelledby="ads-title"
        className="pt-4"
        onPointerDown={() => {
          lastTouch.current = Date.now();
        }}
      >
        <div className="mb-3 flex items-center gap-2 ps-4 pe-4">
          <h2 id="ads-title" className="text-lg font-bold">
            {t('home.ads.title')}
          </h2>
          {ads.data ? (
            <span className="text-sm text-sub tabular-nums">
              {t('home.ads.count', { count: formatCount(mine.length) })}
            </span>
          ) : null}
        </div>
        <AdTabs tabs={tabs} selected={tab} onSelect={chooseTab} onPublish={publish} />
        {ads.isPending ? (
          <div className="aspect-video animate-pulse bg-chip" />
        ) : (
          <AdCarousel
            key={view.key}
            ads={ordered}
            startId={view.startId}
            onCurrentChange={onCurrentChange}
            perAd={stats.data?.perAd ?? {}}
            views={views.data ?? {}}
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
