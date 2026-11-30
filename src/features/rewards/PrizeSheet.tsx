import { Clipboard } from '@capacitor/clipboard';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyPrize } from '@/api/draws';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { firstName } from '@/lib/format';
import { renderCertificate, shareOrDownload } from './certificate';
import { formatDate } from './format';

/** «🎁 حمّل جايزتك»: code, link and a certificate image — the winner only (HANDOFF §3.5). */
export function PrizeSheet({ roundId, onClose }: { roundId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const prize = useQuery({
    queryKey: ['prize', roundId],
    queryFn: () => getMyPrize(roundId ?? ''),
    enabled: Boolean(roundId),
    retry: false,
  });
  const p = prize.data;

  const copy = async () => {
    if (!p?.code) return;
    try {
      await Clipboard.write({ string: p.code });
      toast(t('rewards.prize.copied'));
    } catch {
      toastError(t('errors.copyFailed'));
    }
  };

  const certificate = async () => {
    if (!p) return;
    setBusy(true);
    try {
      const blob = await renderCertificate(t, p, formatDate(p.drawnAt ?? new Date().toISOString()));
      if ((await shareOrDownload(blob, t('rewards.prize.card.fileName'))) === 'downloaded') {
        toast(t('rewards.prize.certificateSaved'));
      }
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={roundId !== null}
      onOpenChange={(o) => !o && onClose()}
      title={p ? t('rewards.prize.title', { name: firstName(p.name) }) : t('rewards.draw.claim')}
    >
      <div className="flex flex-col gap-3 pb-2 text-center">
        {prize.isPending ? <p className="py-6 text-sm text-sub">{t('common.loading')}</p> : null}
        {prize.isError ? (
          <p role="alert" className="py-6 text-sm font-semibold text-danger">
            {errorText(prize.error)}
          </p>
        ) : null}
        {p ? (
          <>
            <div aria-hidden className="text-5xl">
              🏆
            </div>
            <p className="text-base">
              {p.sponsor
                ? t('rewards.prize.wonSponsor', { title: p.title, sponsor: p.sponsor })
                : t('rewards.prize.won', { title: p.title })}
            </p>
            {p.code ? (
              <>
                <p className="text-sm text-sub">{t('rewards.prize.code')}</p>
                <p
                  dir="ltr"
                  className="rounded-sheet bg-gold-soft px-4 py-4 font-mono text-2xl font-bold tracking-wider text-gold-ink select-all"
                >
                  {p.code}
                </p>
                <Button block onClick={() => void copy()}>
                  {t('rewards.prize.copy')}
                </Button>
              </>
            ) : (
              <p className="text-sm text-sub">{t('rewards.prize.noCode')}</p>
            )}
            {p.link ? (
              <a
                href={p.link}
                target="_blank"
                rel="noopener noreferrer"
                className="relative inline-flex h-9 w-full items-center justify-center rounded-pill bg-chip px-4 text-sm font-semibold hover:bg-chip-hover after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
              >
                {t('rewards.prize.openLink')}
              </a>
            ) : null}
            <Button variant="primary" block disabled={busy} onClick={() => void certificate()}>
              {t('rewards.prize.certificate')}
            </Button>
            <Button block onClick={onClose}>
              {t('rewards.prize.done')}
            </Button>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
