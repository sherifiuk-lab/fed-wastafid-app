import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { setMyArea } from '@/api/account';
import type { DrawItem } from '@/api/draws';
import { drawRule } from '@/api/prizes';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { AvatarEditor } from '@/features/profile/AvatarEditor';
import { money } from '@/features/wallet/money';
import { useWallet } from '@/features/wallet/queries';
import { useSession } from '@/state/session';
import { formatCount } from '@/lib/format';
import { formatCountdownLength } from './format';
import { pointsValueNote } from './pointsValue';
import { useJoinDraw } from './useJoinDraw';

/** Confirmation before joining: says how many points will be deducted. */
export function JoinSheet({
  item,
  balance,
  onClose,
  stay = false,
  art,
}: {
  item: DrawItem | null;
  balance: number;
  onClose: () => void;
  /** Joined from a broadcast: don't leave it. */
  stay?: boolean;
  /** A picture instead of the gift, with what it costs and what stays as two numbers. */
  art?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={item !== null}
      onOpenChange={(o) => !o && onClose()}
      title={item ? t('rewards.confirm.title', { title: item.title }) : ''}
    >
      {item ? (
        <JoinBody
          key={item.rewardId}
          item={item}
          balance={balance}
          onClose={onClose}
          stay={stay}
          art={art}
        />
      ) : null}
    </Sheet>
  );
}

function JoinBody({
  item,
  balance,
  onClose,
  stay = false,
  art,
}: {
  item: DrawItem;
  balance: number;
  onClose: () => void;
  /** Joined from a broadcast: don't leave it. */
  stay?: boolean;
  /** A picture instead of the gift, with what it costs and what stays as two numbers. */
  art?: ReactNode;
}) {
  const { t } = useTranslation();
  const join = useJoinDraw(stay);
  const account = useSession((s) => s.account);
  // The photo is mandatory before joining any draw: asked once, when it is missing.
  const [gate, setGate] = useState(() => !account?.avatar);
  const [area, setArea] = useState('');
  // «جايزة واحدة لكل شخص»: ticked the first time only; the line itself always shows.
  const queryClient = useQueryClient();
  const phone = account?.phone ?? '';
  const rule = useQuery({
    queryKey: ['draw-rule', phone],
    queryFn: () => drawRule(phone),
    enabled: Boolean(phone),
    staleTime: Infinity,
    retry: false,
  });
  const agreed = rule.data === true;
  const [ticked, setTicked] = useState(false);
  const wallet = useWallet();
  const note = pointsValueNote(wallet.data, item.points, balance, item.deduct);

  if (gate && account) {
    const hasPhoto = Boolean(account.avatar);
    return (
      <div className="flex flex-col gap-4 pb-2 text-center">
        <h3 className="text-lg font-bold">{t('rewards.photoGate.title')}</h3>
        <p className="text-sm text-sub">{t('rewards.photoGate.body')}</p>
        <AvatarEditor />
        <TextField
          label={t('rewards.photoGate.area')}
          value={area}
          maxLength={80}
          onChange={(e) => {
            setArea(e.target.value);
          }}
        />
        <div className="flex gap-2">
          <Button size="lg" className="flex-1" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            className="flex-1"
            disabled={!hasPhoto}
            onClick={() => {
              if (area.trim()) void setMyArea(account.phone, area.trim()).catch(() => undefined);
              setGate(false);
            }}
          >
            {t('rewards.photoGate.next')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      {
        <div className="flex flex-col gap-4 pb-2 text-center">
          {art ?? (
            <div aria-hidden className="text-4xl">
              🎁
            </div>
          )}
          {art && item.deduct ? (
            <dl className="grid grid-cols-2 gap-2.5 text-start">
              <div className="rounded-2xl bg-gold-soft px-4 py-3 text-gold-ink">
                <dt className="text-sm">{t('live.joinCost')}</dt>
                <dd className="text-xl font-extrabold">
                  {t('live.pointsN', { n: formatCount(item.points) })}
                </dd>
              </div>
              <div className="rounded-2xl bg-chip px-4 py-3">
                <dt className="text-sm">{t('live.joinLeft')}</dt>
                <dd className="text-xl font-extrabold">
                  {t('live.pointsN', { n: formatCount(balance - item.points) })}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-base">
              {item.deduct
                ? t('rewards.confirm.deduct', {
                    points: formatCount(item.points),
                    have: formatCount(balance),
                  })
                : t('rewards.confirm.noDeduct', { points: formatCount(item.points) })}
            </p>
          )}
          {note ? (
            <div className="flex items-start gap-2 rounded-2xl bg-gold-soft px-3 py-2.5 text-start text-sm leading-relaxed text-gold-ink">
              <span aria-hidden>💡</span>
              <p>
                {t('rewards.confirm.moneyNote', {
                  points: formatCount(item.points),
                  value: money(note.piasters),
                })}{' '}
                {t('rewards.confirm.moneyCheer', { left: formatCount(note.left) })}
              </p>
            </div>
          ) : null}
          <p className="text-sm text-sub">
            {t('rewards.confirm.rules', {
              min: formatCount(item.min),
              countdown: formatCountdownLength(t, item.countdownMinutes),
            })}
          </p>
          <div className="rounded-2xl border border-gold bg-gold-soft px-3 py-2.5 text-start text-sm leading-relaxed text-gold-ink">
            <p className="font-bold">
              <span aria-hidden>🛡</span> {t('rewards.rule.title')}
            </p>
            <p>{t('rewards.rule.body')}</p>
            {item.cash ? <p>{t('rewards.rule.cash')}</p> : null}
          </div>
          {agreed || rule.isLoading ? null : (
            <label className="flex min-h-tap cursor-pointer items-center gap-2.5 text-start text-sm font-semibold">
              <input
                type="checkbox"
                checked={ticked}
                onChange={(e) => {
                  setTicked(e.target.checked);
                }}
                className="size-5 shrink-0 accent-ink"
              />
              {t('rewards.rule.agree')}
            </label>
          )}
          <div className="flex gap-2">
            <Button size="lg" className="flex-1" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="lg"
              className="flex-1"
              disabled={join.isPending || !(agreed || ticked)}
              onClick={() => {
                // Kept on the server; if that fails it is only asked again next time.
                if (!agreed)
                  void drawRule(phone, true)
                    .then((ok) => queryClient.setQueryData(['draw-rule', phone], ok))
                    .catch(() => undefined);
                join.mutate(item.rewardId, { onSettled: onClose });
              }}
            >
              {join.isPending ? t('common.loading') : t('rewards.confirm.join')}
            </Button>
          </div>
        </div>
      }
    </>
  );
}
