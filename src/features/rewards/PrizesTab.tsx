import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { DrawItem } from '@/api/draws';
import { Button } from '@/components/ui/Button';
import { formatCount } from '@/lib/format';
import { formatClock } from '@/lib/wheel';
import { ShareItemButton } from '@/features/engagement/ShareItemButton';
import { useSession } from '@/state/session';
import { formatDateTime } from './format';
import { JoinSheet } from './JoinSheet';
import { LiveOnlyChip, LiveOnlyJoin } from './JoinWhere';
import { useMyDraws } from './queries';
import { isDrawing, isFull } from './status';

function StatusChip({ item, now }: { item: DrawItem; now: number }) {
  const { t } = useTranslation();
  if (item.status === 'counting') {
    return (
      <span className="rounded-chip bg-live-soft px-1.5 text-xs font-semibold text-danger">
        {isDrawing(item, now)
          ? t('rewards.status.drawing')
          : t('rewards.status.counting', {
              clock: formatClock(Date.parse(item.drawAt ?? '') - now),
            })}
      </span>
    );
  }
  if (item.status === 'drawn') {
    return (
      <span className="rounded-chip bg-gold-soft px-1.5 text-xs font-semibold text-gold-ink">
        {t('rewards.status.drawn')}
      </span>
    );
  }
  return (
    <span className="rounded-chip bg-chip px-1.5 text-xs font-semibold text-sub">
      {t('rewards.status.open', { joined: formatCount(item.joined), min: formatCount(item.min) })}
    </span>
  );
}

function RewardRow({
  item,
  balance,
  now,
  onJoin,
}: {
  item: DrawItem;
  balance: number;
  now: number;
  onJoin: (item: DrawItem) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const signedIn = useSession((s) => Boolean(s.account));
  const openAuth = useSession((s) => s.openAuth);
  const percent = Math.max(
    3,
    Math.min(100, Math.round((balance / Math.max(1, item.points)) * 100)),
  );
  const enough = balance >= item.points;
  const openDraw = () => void navigate(`/rewards/draw/${item.rewardId}`);

  let action;
  if (item.status === 'drawn')
    action = <Button onClick={openDraw}>{t('rewards.button.winner')}</Button>;
  else if (item.meJoined) action = <Button onClick={openDraw}>{t('rewards.button.joined')}</Button>;
  else if (isDrawing(item, now))
    action = <Button onClick={openDraw}>{t('rewards.button.drawing')}</Button>;
  else if (isFull(item, now))
    action = <Button onClick={openDraw}>{t('rewards.button.full')}</Button>;
  else if (item.liveOnly) action = <LiveOnlyJoin item={item} />;
  else if (!signedIn || enough)
    action = (
      <Button
        variant="primary"
        onClick={() => (signedIn ? onJoin(item) : openAuth({ mode: 'signup' }))}
      >
        {t('rewards.button.join')}
      </Button>
    );
  else
    action = <Button disabled>{t('rewards.button.need', { count: item.points - balance })}</Button>;

  return (
    <li className="flex gap-3 py-4">
      <span
        aria-hidden
        className="grid size-12 shrink-0 place-items-center rounded-full bg-gold-soft text-2xl"
      >
        🎁
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base leading-snug font-bold">{item.title}</h3>
          <span className="shrink-0 rounded-chip bg-gold-soft px-2 py-0.5 text-xs font-bold text-gold-ink tabular-nums">
            {t('rewards.points', { count: item.points })}
          </span>
        </div>
        {item.description ? <p className="text-sm text-sub">{item.description}</p> : null}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-sub">
          {item.sponsor ? (
            <>
              <span>{t('rewards.sponsor', { name: item.sponsor })}</span>
              <span aria-hidden>•</span>
            </>
          ) : null}
          <span>
            {item.winnersCount > 1
              ? t('rewards.winnersMany', { count: item.winnersCount })
              : t('rewards.winnersOne')}
          </span>
          <StatusChip item={item} now={now} />
          {item.liveOnly ? <LiveOnlyChip /> : null}
        </div>
        {signedIn ? (
          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className={enough ? 'font-bold text-ok' : 'text-sub'}>
                {enough
                  ? t('rewards.enough')
                  : t('rewards.mine', {
                      have: formatCount(balance),
                      need: formatCount(item.points),
                    })}
              </span>
              <span className="text-sub tabular-nums">{percent}%</span>
            </div>
            <div
              role="progressbar"
              aria-label={t('rewards.progressLabel')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="flex h-1.5 overflow-hidden rounded-pill bg-chip"
            >
              <div
                className={enough ? 'h-full bg-wa' : 'h-full bg-gold'}
                style={{ width: `${String(percent)}%` }}
              />
            </div>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {action}
          <ShareItemButton
            kind="reward"
            id={item.rewardId}
            message={(url) => t('share.reward', { title: item.title, url })}
          />
        </div>
      </div>
    </li>
  );
}

function MyDraws() {
  const { t } = useTranslation();
  const draws = useMyDraws();
  const rows = draws.data ?? [];
  return (
    <section aria-labelledby="my-draws" className="ps-4 pe-4 py-4">
      <h2 id="my-draws" className="mb-2 text-lg font-bold">
        {t('rewards.myDraws.title')}
      </h2>
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((d) => (
            <li key={d.round_id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{d.title}</p>
                <p className="text-xs text-sub">
                  {formatDateTime(d.joined_at)}
                  {d.points_paid ? ` • ${t('rewards.myDraws.paid', { count: d.points_paid })}` : ''}
                </p>
              </div>
              <span
                className={
                  d.won
                    ? 'shrink-0 rounded-chip bg-gold-soft px-2 py-0.5 text-xs font-bold text-gold-ink'
                    : 'shrink-0 rounded-chip bg-chip px-2 py-0.5 text-xs font-semibold text-sub'
                }
              >
                {d.won ? t('rewards.myDraws.status.won') : t(`rewards.myDraws.status.${d.status}`)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-4 text-sm text-sub">{t('rewards.myDraws.empty')}</p>
      )}
    </section>
  );
}

/** «الجوايز» tab: every reward, how close I am, and the right action for its round. */
export function PrizesTab({
  items,
  balance,
  now,
}: {
  items: readonly DrawItem[];
  balance: number;
  now: number;
}) {
  const { t } = useTranslation();
  const signedIn = useSession((s) => Boolean(s.account));
  const [joining, setJoining] = useState<DrawItem | null>(null);
  return (
    <div className="divide-y divide-line">
      <section className="ps-4 pe-4">
        {items.length ? (
          <ul className="divide-y divide-line">
            {items.map((item) => (
              <RewardRow
                key={item.rewardId}
                item={item}
                balance={balance}
                now={now}
                onJoin={setJoining}
              />
            ))}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-sub">{t('rewards.empty')}</p>
        )}
      </section>
      {signedIn ? <MyDraws /> : null}
      <JoinSheet
        item={joining}
        balance={balance}
        onClose={() => {
          setJoining(null);
        }}
      />
    </div>
  );
}
