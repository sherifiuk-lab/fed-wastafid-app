import { useMutation } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { confirmCouponCode, peekCouponCode } from '@/api/engagement';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { useErrorText } from '@/features/account/useErrorText';
import { tap } from '@/features/rewards/celebrate';
import { formatDateTime } from '@/features/rewards/format';
import { useSession } from '@/state/session';
import { QrScanner } from './QrScanner';

const autoKey = (phone: string) => `fw.coupon-auto-deliver.${phone}`;

/** «سلّم تلقائي بعد المسح»: kept on this phone, per account. */
function readAutoDeliver(phone: string): boolean {
  try {
    return localStorage.getItem(autoKey(phone)) === '1';
  } catch {
    return false;
  }
}

function writeAutoDeliver(phone: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(autoKey(phone), '1');
    else localStorage.removeItem(autoKey(phone));
  } catch {
    // Private mode: the switch still works until the app closes.
  }
}

/** What the person handing over sees about one code. */
export interface ScanCard {
  code: string;
  title: string;
  name: string;
  phone: string;
  /** Delivered now (by this scan or the button). */
  delivered: boolean;
  /** Was already handed over before this scan. */
  usedAt: string | null;
  /** Who handed it over that time. */
  usedBy?: string | null;
}

/**
 * Scan or type the buyer's code. With «تسليم تلقائي» on, a scan hands the coupon over at once
 * and shows who got it; otherwise it shows the buyer's name and number with «تم التسليم».
 * Any phone logged into an account with the permission can do it (the server checks).
 */
export function CouponScanPanel({ onDelivered }: { onDelivered: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [auto, setAuto] = useState(() => readAutoDeliver(phone));
  const [scanning, setScanning] = useState(false);
  const [typed, setTyped] = useState('');
  const [card, setCard] = useState<ScanCard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const deliver = useMutation({
    mutationFn: (code: string) => confirmCouponCode(phone, code),
    onSuccess: (r, code) => {
      tap();
      setCard({
        code: r.code ?? code.toUpperCase(),
        title: r.title,
        name: r.name || r.member,
        phone: r.phone ?? '',
        delivered: true,
        usedAt: null,
      });
      setError(null);
      setTyped('');
      onDelivered();
    },
    onError: (e) => {
      setError(errorText(e));
    },
  });
  const peek = useMutation({
    mutationFn: (code: string) => peekCouponCode(phone, code),
    onSuccess: (r) => {
      tap();
      setCard({
        code: r.code,
        title: r.title,
        name: r.name,
        phone: r.phone,
        delivered: false,
        usedAt: r.used_at,
        usedBy: r.delivered_by_name,
      });
      setError(null);
      setTyped('');
    },
    onError: (e) => {
      setError(errorText(e));
    },
  });
  const busy = deliver.isPending || peek.isPending;

  const handle = useCallback(
    (raw: string) => {
      const code = raw.trim().toUpperCase();
      if (!code || busy) return;
      setCard(null);
      setError(null);
      if (auto) deliver.mutate(code);
      else peek.mutate(code);
    },
    [auto, busy, deliver, peek],
  );

  const next = () => {
    setCard(null);
    setError(null);
  };
  // In manual mode the camera waits while a buyer is on screen and not handed over yet.
  const waiting = card !== null && !card.delivered && !card.usedAt;

  const result = (
    <>
      {error ? (
        <p role="alert" className="rounded-chip bg-gold-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {card ? (
        <BuyerCard
          card={card}
          busy={deliver.isPending}
          onDeliver={() => deliver.mutate(card.code)}
          onNext={next}
        />
      ) : null}
    </>
  );

  return (
    <div className="flex flex-col gap-2 rounded-chip bg-chip p-3">
      <AutoSwitch
        on={auto}
        onChange={(on) => {
          setAuto(on);
          writeAutoDeliver(phone, on);
        }}
      />
      <Button
        variant="primary"
        size="lg"
        block
        onClick={() => {
          next();
          setScanning(true);
        }}
      >
        📷 {t('advertiser.scan.open')}
      </Button>
      <form
        noValidate
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          handle(typed);
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField
            label={t('advertiser.coupon.codeLabel')}
            dir="ltr"
            autoCapitalize="characters"
            placeholder="FW-XXXX-XXXX"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value.toUpperCase());
              setError(null);
            }}
          />
        </div>
        <Button type="submit" disabled={busy || !typed.trim()}>
          {t('advertiser.coupon.confirm')}
        </Button>
      </form>
      {scanning ? null : result}
      <Sheet
        open={scanning}
        onOpenChange={(o) => {
          setScanning(o);
        }}
        title={t('advertiser.scan.title')}
        description={auto ? t('advertiser.scan.autoOnHint') : t('advertiser.scan.autoOffHint')}
      >
        <div className="flex flex-col gap-3 pb-2">
          {scanning ? <QrScanner onCode={handle} paused={busy || waiting} /> : null}
          {busy ? <p className="text-center text-sm text-sub">{t('common.loading')}</p> : null}
          {result}
          {!card && !error && !busy ? (
            <p className="text-center text-sm text-sub">{t('advertiser.scan.point')}</p>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}

function AutoSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{t('advertiser.scan.auto')}</p>
        <p className="text-xs text-sub">
          {on ? t('advertiser.scan.autoOnHint') : t('advertiser.scan.autoOffHint')}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={t('advertiser.scan.auto')}
        onClick={() => {
          onChange(!on);
        }}
        className={cn(
          "relative h-7 w-12 shrink-0 rounded-full transition-colors after:absolute after:-inset-2 after:content-['']",
          on ? 'bg-brand' : 'bg-[#c9d1d5]',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'absolute top-1 size-5 rounded-full bg-white shadow transition-all',
            on ? 'start-1' : 'end-1',
          )}
        />
      </button>
    </div>
  );
}

function BuyerCard({
  card,
  busy,
  onDeliver,
  onNext,
}: {
  card: ScanCard;
  busy: boolean;
  onDeliver: () => void;
  onNext: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className={cn(
        'flex flex-col gap-2 rounded-chip p-3',
        card.delivered ? 'bg-gold-soft' : 'bg-surface',
      )}
    >
      <p className="text-xs text-sub">«{card.title}»</p>
      <p className="text-lg font-bold">{card.name || '—'}</p>
      {card.phone ? (
        <p className="text-sm tabular-nums">
          <bdi dir="ltr">{card.phone}</bdi>
        </p>
      ) : null}
      <code dir="ltr" className="self-start rounded-chip bg-chip px-2 py-1 text-sm font-bold">
        {card.code}
      </code>
      {card.delivered ? (
        <p className="font-bold text-ok">{t('coupons.delivery.done')}</p>
      ) : card.usedAt ? (
        <p className="font-semibold text-danger">
          {t('advertiser.scan.usedBefore', { date: formatDateTime(card.usedAt) })}
          {card.usedBy ? ` • ${t('coupons.delivery.by', { name: card.usedBy })}` : ''}
        </p>
      ) : (
        <Button variant="primary" size="lg" block disabled={busy} onClick={onDeliver}>
          {busy ? t('common.saving') : t('coupons.delivery.deliver')}
        </Button>
      )}
      {card.delivered || card.usedAt ? (
        <Button onClick={onNext}>{t('advertiser.scan.next')}</Button>
      ) : null}
    </div>
  );
}
