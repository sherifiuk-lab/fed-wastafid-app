import { Clipboard } from '@capacitor/clipboard';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyShareCard } from '@/api/follows';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { usePersonalLink } from '@/features/account/queries';
import { shareOrDownload } from '@/features/rewards/certificate';
import { firstName } from '@/lib/format';
import { openExternal, whatsAppShareUrl } from '@/lib/whatsapp';
import { useSession } from '@/state/session';
import { ProfileCard } from './ProfileCard';
import { renderShareCard } from './shareCard';

/** My profile link: the personal (referral) link, opening on my page. */
function useProfileLink(): string | null {
  const account = useSession((s) => s.account);
  const link = usePersonalLink();
  const card = useMyShareCardQuery();
  if (!link || !account || !card.data) return null;
  const n = encodeURIComponent(firstName(account.name));
  return `${link}&n=${n}#/u/${card.data.id}`;
}

function useMyShareCardQuery() {
  const phone = useSession((s) => s.account?.phone);
  return useQuery({
    queryKey: ['my-share-card', phone ?? ''],
    queryFn: () => getMyShareCard(phone ?? ''),
    enabled: Boolean(phone),
    staleTime: 60_000,
    retry: false,
  });
}

/** «شارك بروفايلك»: the same white card as my profile, to WhatsApp, as an image, or a link. */
export function ShareProfileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const card = useMyShareCardQuery();
  const url = useProfileLink();
  const [busy, setBusy] = useState(false);
  if (!account) return null;

  const whatsapp = () => {
    if (!url) {
      toastError(t('tree.noPublicLink'));
      return;
    }
    openExternal(whatsAppShareUrl(t('follows.share.message', { url })));
  };
  const image = async () => {
    if (!card.data) return;
    setBusy(true);
    try {
      const blob = await renderShareCard(t, card.data);
      const how = await shareOrDownload(blob, 'profile.png');
      if (how === 'downloaded') toast(t('follows.share.saved'));
    } catch {
      toastError(t('follows.share.imageFailed'));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!url) {
      toastError(t('tree.noPublicLink'));
      return;
    }
    try {
      await Clipboard.write({ string: url });
      toast(t('follows.share.copied'));
    } catch {
      toastError(t('errors.copyFailed'));
    }
  };

  const actions = [
    { key: 'whatsapp', icon: '💬', bg: 'bg-wa text-on-wa', run: whatsapp },
    { key: 'image', icon: '🖼️', bg: 'bg-chip text-ink', run: () => void image() },
    { key: 'copy', icon: '🔗', bg: 'bg-chip text-ink', run: () => void copy() },
  ] as const;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('follows.share.title')}
      description={t('follows.share.body')}
    >
      <div className="-mx-4 bg-canvas px-3 py-3">
        {card.data ? (
          <div className="overflow-hidden rounded-sheet border border-line shadow-sm">
            <ProfileCard card={card.data}>
              <span className="mt-4 rounded-pill bg-brand px-6 py-2 text-sm font-extrabold text-white">
                {t('follows.share.followMe')}
              </span>
              <span className="mt-3 text-xs text-sub">
                {t('follows.share.footer')} · {t('app.name')}
              </span>
            </ProfileCard>
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>
        )}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 pb-2">
        {actions.map((a) => (
          <button
            key={a.key}
            type="button"
            disabled={busy || !card.data}
            onClick={a.run}
            className={`flex flex-col items-center gap-1 rounded-chip py-3 text-sm font-bold disabled:opacity-50 ${a.bg}`}
          >
            <span aria-hidden className="text-2xl">
              {a.icon}
            </span>
            {t(`follows.share.${a.key}`)}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
