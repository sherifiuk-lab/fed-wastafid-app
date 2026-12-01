import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import type { ContactCandidate } from '@/lib/contacts/parse';
import { legalUrl } from '@/lib/legal';
import { useSession } from '@/state/session';
import { useOpenDeviceContacts } from './useOpenDeviceContacts';
import { readConsent, saveConsent, shouldAskConsent } from './consent';

/** First visit after sign-up: ask before reading contacts (HANDOFF §3.1). */
export function ConsentSheet({ onNative }: { onNative: (list: ContactCandidate[]) => void }) {
  const { t } = useTranslation();
  const signedIn = useSession((s) => Boolean(s.account));
  const authOpen = useSession((s) => Boolean(s.auth));
  const needsGovernorate = useSession((s) => Boolean(s.account && !s.account.governorate));
  const [ask, setAsk] = useState(false);
  const openDevice = useOpenDeviceContacts(onNative);

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    void readConsent().then((c) => {
      if (!cancelled && shouldAskConsent(c)) setAsk(true);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const later = () => {
    void saveConsent('later');
    setAsk(false);
  };

  return (
    <Sheet
      open={ask && signedIn && !authOpen && !needsGovernorate}
      onOpenChange={(o) => !o && later()}
      title={t('home.consent.title')}
      description={t('home.consent.body')}
    >
      <a
        href={legalUrl('privacy')}
        target="_blank"
        rel="noopener noreferrer"
        className="mb-3 inline-block text-sm font-semibold text-ink underline underline-offset-2"
      >
        {t('home.consent.privacy')}
      </a>
      <div className="flex gap-2 pb-2">
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          onClick={() => {
            setAsk(false);
            void openDevice();
          }}
        >
          {t('home.consent.accept')}
        </Button>
        <Button size="lg" className="flex-1" onClick={later}>
          {t('home.consent.later')}
        </Button>
      </div>
    </Sheet>
  );
}
