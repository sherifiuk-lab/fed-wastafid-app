import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyCouponOffers, redeemCoupon } from '@/api/engagement';
import { pinLiveCoupon, pinLiveNote, type LiveCoupon } from '@/api/live';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toastError } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { LiveIcon } from './LiveIcons';
import { PrizeChoices } from './LivePrize';

/** The line the host pinned, under the top of the video. */
export function PinnedNote({ text }: { text: string | undefined }) {
  const { t } = useTranslation();
  if (!text) return null;
  return (
    <p
      aria-label={t('live.pinned')}
      role="note"
      className="relative mx-4 mt-2 flex items-center gap-2 rounded-2xl bg-stage/85 px-3 py-2 text-sm font-bold break-words"
    >
      <span className="text-[#ffe08a]">
        <LiveIcon name="pin" size={18} />
      </span>
      <span dir="auto" className="min-w-0 short:line-clamp-1">
        {text}
      </span>
    </p>
  );
}

/** The host's coupon over the video: bought with points without leaving the broadcast. */
export function CouponOffer({ coupon: c, onBought }: { coupon: LiveCoupon; onBought: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const qc = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [open, setOpen] = useState(false);
  const buy = useMutation({
    mutationFn: () => redeemCoupon(phone, c.id),
    onSuccess: () => {
      for (const key of [['coupons'], ['my-coupons', phone], queryKeys.points(phone)])
        void qc.invalidateQueries({ queryKey: key });
      onBought();
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
  const code = buy.data?.code;
  return (
    <div className="flex items-center gap-2 rounded-pill bg-white p-1.5 ps-4 text-[#0f2420]">
      <span className="text-[#9a5b00]">
        <LiveIcon name="ticket" size={24} />
      </span>
      <p className="min-w-0 flex-1 truncate text-sm font-extrabold">{c.title}</p>
      {c.mine ? (
        <span className="px-2 text-sm font-bold text-[#00664f]">{t('live.couponMine')}</span>
      ) : c.remaining < 1 ? (
        <span className="px-2 text-sm font-bold">{t('live.couponSold')}</span>
      ) : (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
          className="h-11 shrink-0 rounded-pill bg-[#d6002b] px-4 text-sm font-extrabold text-white"
        >
          {t('live.couponBuy', { n: formatCount(c.points_cost) })}
        </button>
      )}
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={c.title}
        description={code ? t('live.couponCode') : t('coupons.confirm', { count: c.points_cost })}
      >
        {code ? (
          <p
            dir="ltr"
            className="mb-3 rounded-sheet bg-gold-soft px-4 py-3 text-center font-mono text-2xl font-bold tracking-wider text-gold-ink select-all"
          >
            {code}
          </p>
        ) : (
          <div className="flex gap-2 pb-2">
            <Button
              size="lg"
              className="flex-1"
              onClick={() => {
                setOpen(false);
              }}
            >
              {t('common.cancel')}
            </Button>
            <Button
              size="lg"
              variant="primary"
              className="flex-1"
              disabled={buy.isPending}
              onClick={() => {
                buy.mutate();
              }}
            >
              {t('coupons.buyNow')}
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

interface HostSheet {
  id: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

/** Runs one of the host's pins, then closes the sheet and asks for the new state. */
function usePin<T>({ onClose, onDone }: HostSheet, run: (v: T) => Promise<void>) {
  const errorText = useErrorText();
  return useMutation({
    mutationFn: run,
    onSuccess: () => {
      onClose();
      onDone();
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
}

export function NoteEditor(props: HostSheet & { text: string }) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [text, setText] = useState(props.text);
  const pin = usePin(props, (v: string) => pinLiveNote(phone, props.id, v));
  return (
    <Sheet
      open={props.open}
      onOpenChange={(o) => {
        if (!o) props.onClose();
      }}
      title={t('live.noteTitle')}
      description={t('live.noteHint')}
    >
      <form
        className="flex flex-col gap-2 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) pin.mutate(text);
        }}
      >
        <input
          value={text}
          maxLength={200}
          aria-label={t('live.noteTitle')}
          onChange={(e) => {
            setText(e.target.value);
          }}
          className="h-12 rounded-chip border border-line bg-surface px-4 text-base"
        />
        <Button type="submit" size="lg" variant="primary" disabled={pin.isPending || !text.trim()}>
          {t('live.notePin')}
        </Button>
        {props.text ? (
          <Button
            size="lg"
            disabled={pin.isPending}
            onClick={() => {
              pin.mutate('');
            }}
          >
            {t('live.noteOff')}
          </Button>
        ) : null}
      </form>
    </Sheet>
  );
}

/** What viewers can take during the broadcast: a prize's draw, a coupon. */
export function GiftPicker(
  props: HostSheet & { current: string | null; currentPrize: string | null },
) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [now] = useState(() => Date.now());
  const offers = useQuery({
    queryKey: ['live', 'offers', phone],
    queryFn: () => getMyCouponOffers(phone),
    enabled: props.open,
  });
  const pin = usePin(props, (v: string | null) => pinLiveCoupon(phone, props.id, v));
  const list = (offers.data ?? []).filter(
    (c) =>
      c.status === 'published' &&
      c.remaining > 0 &&
      (!c.expires_at || Date.parse(c.expires_at) > now),
  );
  return (
    <Sheet
      open={props.open}
      onOpenChange={(o) => {
        if (!o) props.onClose();
      }}
      title={t('live.giftTitle')}
    >
      <PrizeChoices
        id={props.id}
        open={props.open}
        current={props.currentPrize}
        onDone={() => {
          props.onClose();
          props.onDone();
        }}
      />
      <section aria-label={t('live.coupons')} className="flex flex-col gap-2 pb-2">
        <h3 className="font-bold">{t('live.coupons')}</h3>
        <p className="text-sm text-sub">{t('live.couponHint')}</p>
        {list.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === props.current}
            disabled={pin.isPending}
            onClick={() => {
              pin.mutate(c.id);
            }}
            className="flex min-h-16 items-center gap-3 rounded-[22px] border-[3px] border-line px-4 py-2 text-start font-bold hover:bg-chip aria-pressed:border-read"
          >
            <LiveIcon name="ticket" size={26} />
            <span className="min-w-0 flex-1">{c.title}</span>
            <span className="shrink-0 text-xs text-sub">
              {t('coupons.leftOf', {
                left: formatCount(c.remaining),
                quantity: formatCount(c.quantity),
              })}
            </span>
          </button>
        ))}
        {list.length === 0 ? (
          <p className="py-4 text-center text-sm text-sub">
            {offers.isPending ? t('common.loading') : t('live.couponNone')}
          </p>
        ) : null}
        {props.current ? (
          <Button
            size="lg"
            disabled={pin.isPending}
            onClick={() => {
              pin.mutate(null);
            }}
          >
            {t('live.couponOff')}
          </Button>
        ) : null}
      </section>
    </Sheet>
  );
}
