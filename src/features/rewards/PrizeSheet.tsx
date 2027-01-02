import { Clipboard } from '@capacitor/clipboard';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getMyPrize } from '@/api/draws';
import { getPrizeContact, type PrizeContact } from '@/api/engagement';
import { WhatsAppIcon } from '@/components/icons';
import { whatsAppChatUrl } from '@/lib/whatsapp';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { firstName } from '@/lib/format';
import { CashForm, CashStatus } from './CashPrize';
import { useCashPrizes } from './cashPrizes';
import { PrizePicture } from './PrizePicture';

const linkBtn =
  "relative inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-pill px-4 text-sm font-semibold after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']";

/** Who gives the prize and how to reach them (WhatsApp, call, e-mail). */
function ContactBlock({ contact, title }: { contact: PrizeContact; title: string }) {
  const { t } = useTranslation();
  if (!contact.phone && !contact.email) return null;
  return (
    <section className="rounded-sheet bg-chip p-3 text-start">
      <p className="text-sm font-bold">
        {contact.kind === 'owner'
          ? t('rewards.prize.contactOwner', { name: contact.name })
          : t('rewards.prize.contactAdmin')}
      </p>
      {contact.phone ? (
        <p className="text-sm text-sub">
          <bdi dir="ltr" className="tabular-nums">
            {contact.phone}
          </bdi>
          {contact.email ? (
            <>
              {' • '}
              <bdi dir="ltr">{contact.email}</bdi>
            </>
          ) : null}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {contact.phone ? (
          <>
            <a
              href={whatsAppChatUrl(contact.phone, t('rewards.prize.contactMessage', { title }))}
              target="_blank"
              rel="noopener noreferrer"
              data-brand-green=""
              className={`${linkBtn} bg-wa font-bold text-on-wa`}
            >
              <WhatsAppIcon />
              {t('rewards.prize.contactWhatsapp')}
            </a>
            <a href={`tel:${contact.phone}`} className={`${linkBtn} bg-surface`}>
              {t('rewards.prize.contactCall')}
            </a>
          </>
        ) : null}
        {contact.email ? (
          <a
            href={`mailto:${contact.email}?subject=${encodeURIComponent(title)}`}
            className={`${linkBtn} bg-surface`}
          >
            {t('rewards.prize.contactEmail')}
          </a>
        ) : null}
      </div>
    </section>
  );
}

/** «🎁 حمّل جايزتك»: code, link and a certificate image — the winner only (HANDOFF §3.5). */
export function PrizeSheet({ roundId, onClose }: { roundId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  // A prize paid as money: its form or its state. Once rejected there is nothing else to show.
  const cashList = useCashPrizes();
  const cash = cashList.data?.find((c) => c.round_id === roundId);
  const rejected = cash?.status === 'rejected';
  const prize = useQuery({
    queryKey: ['prize', roundId],
    queryFn: () => getMyPrize(roundId ?? ''),
    enabled: Boolean(roundId) && !cashList.isLoading && !rejected,
    retry: false,
  });
  const p = rejected ? undefined : prize.data;
  const contact = useQuery({
    queryKey: ['prize-contact', roundId],
    queryFn: () => getPrizeContact(roundId ?? ''),
    enabled: Boolean(roundId) && (prize.isSuccess || rejected),
    retry: false,
  });

  const copy = async () => {
    if (!p?.code) return;
    try {
      await Clipboard.write({ string: p.code });
      toast(t('rewards.prize.copied'));
    } catch {
      toastError(t('errors.copyFailed'));
    }
  };

  return (
    <Sheet
      open={roundId !== null}
      onOpenChange={(o) => !o && onClose()}
      title={
        p
          ? t('rewards.prize.title', { name: firstName(p.name) })
          : cash
            ? cash.title
            : t('rewards.draw.claim')
      }
    >
      <div className="flex flex-col gap-3 pb-2 text-center">
        {prize.isPending && !rejected ? (
          <p className="py-6 text-sm text-sub">{t('common.loading')}</p>
        ) : null}
        {rejected ? (
          <>
            <CashStatus prize={cash} />
            {contact.data ? <ContactBlock contact={contact.data} title={cash.title} /> : null}
            <Button block onClick={onClose}>
              {t('rewards.prize.done')}
            </Button>
          </>
        ) : null}
        {prize.isError && !rejected ? (
          <p role="alert" className="py-6 text-sm font-semibold text-danger">
            {errorText(prize.error)}
          </p>
        ) : null}
        {p ? (
          <>
            <p className="text-base">
              {p.sponsor
                ? t('rewards.prize.wonSponsor', { title: p.title, sponsor: p.sponsor })
                : t('rewards.prize.won', { title: p.title })}
            </p>
            {cash ? (
              cash.status === 'none' ? (
                <CashForm prize={cash} />
              ) : (
                <CashStatus prize={cash} />
              )
            ) : null}
            <PrizePicture prize={p} />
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
            ) : cash ? null : (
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
            {contact.data ? <ContactBlock contact={contact.data} title={p.title} /> : null}
            <Button block onClick={onClose}>
              {t('rewards.prize.done')}
            </Button>
          </>
        ) : null}
      </div>
    </Sheet>
  );
}
