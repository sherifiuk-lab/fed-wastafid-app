import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  deleteReward,
  drawAction,
  getAdminDraws,
  getOwners,
  listAdsAdmin,
  listRewardRequests,
  listRewardsAdmin,
  reviewRewardRequest,
  saveReward,
  type OwnerInfo,
  type RewardRequestRow,
  type AdminDraw,
  type RewardRow,
} from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { formatCountdownLength, formatDateTime } from '@/features/rewards/format';
import { JoinWherePicker, LiveOnlyChip } from '@/features/rewards/JoinWhere';
import { useServerNow } from '@/features/rewards/queries';
import { digitsOnly } from '@/lib/phone';
import { prizeCodes } from '@/lib/prizeCodes';
import { formatClock } from '@/lib/wheel';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { AdLinkPicker } from '@/features/advertiser/AdLinkPicker';
import { useAdminMutation } from './useAdminMutation';

interface RewardDraft {
  cash: boolean;
  liveOnly: boolean;
  adId: string;
  title: string;
  description: string;
  points: string;
  min: string;
  winners: string;
  sponsor: string;
  deduct: boolean;
  /** Countdown once the draw is full: hours (0–23) and minutes (0–59), at least 1 minute. */
  hours: string;
  minutes: string;
  codes: string;
  link: string;
}

/** 1 minute to 23:59 (database check: 1–1439). */
export const MAX_COUNTDOWN_MINUTES = 23 * 60 + 59;

/** Total minutes, or null when out of range (hours 0–23, minutes 0–59, at least 1 minute). */
const countdownMinutes = (d: Pick<RewardDraft, 'hours' | 'minutes'>): number | null => {
  const h = Number.parseInt(digitsOnly(d.hours) || '0', 10);
  const m = Number.parseInt(digitsOnly(d.minutes) || '0', 10);
  const total = h * 60 + m;
  return h > 23 || m > 59 || total < 1 || total > MAX_COUNTDOWN_MINUTES ? null : total;
};

const clampInt = (v: string, min: number, max: number, fallback: number) => {
  const n = Number.parseInt(digitsOnly(v), 10);
  return Number.isNaN(n) ? fallback : Math.max(min, Math.min(max, n));
};

function RewardForm({
  reward,
  draw,
  nextSort,
  onDone,
}: {
  reward: RewardRow | null;
  draw: AdminDraw | undefined;
  nextSort: number;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const ads = useQuery({ queryKey: ['admin', 'ads'], queryFn: listAdsAdmin });
  const [d, setD] = useState<RewardDraft>({
    liveOnly: reward?.live_only ?? false,
    cash: reward?.cash ?? false,
    adId: reward?.ad_id ?? '',
    title: reward?.title ?? '',
    description: reward?.description ?? '',
    points: String(reward?.points ?? 10),
    min: String(reward?.min_participants ?? 10),
    winners: String(reward?.winners_count ?? 1),
    sponsor: reward?.sponsor_name ?? '',
    deduct: reward?.deduct_points ?? true,
    hours: String(Math.floor((reward?.countdown_minutes ?? 59) / 60)),
    minutes: String((reward?.countdown_minutes ?? 59) % 60),
    // A new reward starts with one generated code per winner.
    codes: draw?.codes ?? (reward ? '' : prizeCodes(1)),
    link: draw?.link ?? '',
  });
  const [error, setError] = useState<string | undefined>();
  const [countdownError, setCountdownError] = useState<string | undefined>();
  // Codes follow the number of winners on a new reward until the admin edits them.
  const [codesEdited, setCodesEdited] = useState(Boolean(reward));
  const set = (patch: Partial<RewardDraft>) => {
    setD((x) => {
      const next = { ...x, ...patch };
      if (patch.winners !== undefined && !codesEdited) {
        const n = Number.parseInt(digitsOnly(patch.winners), 10);
        if (n >= 1 && n <= 100) next.codes = prizeCodes(n);
      }
      return next;
    });
    setError(undefined);
    setCountdownError(undefined);
  };
  const save = useAdminMutation(
    () =>
      saveReward(
        reward?.id ?? null,
        {
          title: d.title.trim(),
          description: d.description.trim(),
          points: clampInt(d.points, 1, 1_000_000, 10),
          min_participants: clampInt(d.min, 1, 100_000, 10),
          winners_count: clampInt(d.winners, 1, 100, 1),
          sponsor_name: d.sponsor.trim().slice(0, 60),
          deduct_points: d.deduct,
          countdown_minutes: countdownMinutes(d) ?? 59,
          ad_id: d.adId || null,
          live_only: d.liveOnly,
          cash: d.cash,
        },
        { codes: d.codes.trim(), link: d.link.trim() },
        nextSort,
      ),
    t('admin.rewards.saved'),
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-3 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!d.title.trim()) {
          setError(t('auth.validation.name'));
          return;
        }
        if (countdownMinutes(d) === null) {
          setCountdownError(t('admin.rewards.countdownInvalid'));
          return;
        }
        save.mutate(undefined, { onSuccess: onDone });
      }}
    >
      <TextField
        label={t('admin.rewards.title')}
        value={d.title}
        error={error}
        onChange={(e) => set({ title: e.target.value })}
      />
      <TextField
        label={t('admin.rewards.description')}
        value={d.description}
        onChange={(e) => set({ description: e.target.value })}
      />
      <JoinWherePicker liveOnly={d.liveOnly} onChange={(liveOnly) => set({ liveOnly })} />
      <div className="grid grid-cols-3 gap-2">
        <TextField
          label={t('admin.rewards.points')}
          inputMode="numeric"
          value={d.points}
          onChange={(e) => set({ points: e.target.value })}
        />
        <TextField
          label={t('admin.rewards.min')}
          inputMode="numeric"
          value={d.min}
          onChange={(e) => set({ min: e.target.value })}
        />
        <TextField
          label={t('admin.rewards.winners')}
          inputMode="numeric"
          value={d.winners}
          onChange={(e) => set({ winners: e.target.value })}
        />
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold text-sub">
          {t('admin.rewards.countdown')}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          <TextField
            label={t('admin.rewards.countdownHours')}
            inputMode="numeric"
            maxLength={2}
            value={d.hours}
            onChange={(e) => set({ hours: e.target.value })}
          />
          <TextField
            label={t('admin.rewards.countdownMinutes')}
            inputMode="numeric"
            maxLength={2}
            value={d.minutes}
            onChange={(e) => set({ minutes: e.target.value })}
          />
        </div>
        <p
          role={countdownError ? 'alert' : undefined}
          className={countdownError ? 'text-sm text-danger' : 'text-xs text-sub'}
        >
          {countdownError ?? t('admin.rewards.countdownHint')}
        </p>
      </fieldset>
      <TextField
        label={t('admin.rewards.sponsor')}
        maxLength={60}
        value={d.sponsor}
        onChange={(e) => set({ sponsor: e.target.value })}
      />
      <label className="flex min-h-tap cursor-pointer items-center gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={d.deduct}
          onChange={(e) => set({ deduct: e.target.checked })}
          className="size-5 accent-ink"
        />
        {t('admin.rewards.deduct')}
      </label>
      <label className="flex min-h-tap cursor-pointer items-start gap-2 text-sm font-semibold">
        <input
          type="checkbox"
          checked={d.cash}
          onChange={(e) => set({ cash: e.target.checked })}
          className="mt-0.5 size-5 shrink-0 accent-ink"
        />
        <span>
          {t('admin.rewards.cash')}
          <span className="block text-xs font-normal text-sub">{t('admin.rewards.cashHint')}</span>
        </span>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-sub">{t('admin.rewards.codes')}</span>
        <textarea
          rows={3}
          dir="ltr"
          value={d.codes}
          onChange={(e) => {
            setCodesEdited(true);
            set({ codes: e.target.value });
          }}
          className="w-full rounded-chip border border-line bg-surface p-3 font-mono fs-16 outline-none focus:border-ink"
        />
      </label>
      <TextField
        label={t('admin.rewards.link')}
        dir="ltr"
        type="url"
        value={d.link}
        onChange={(e) => set({ link: e.target.value })}
      />
      <AdLinkPicker ads={ads.data ?? []} value={d.adId} onChange={(adId) => set({ adId })} />
      <Button type="submit" variant="primary" size="lg" block disabled={save.isPending}>
        {save.isPending ? t('common.saving') : t('admin.rewards.save')}
      </Button>
    </form>
  );
}

function DrawBlock({
  draw,
  now,
  onAction,
}: {
  draw: AdminDraw;
  now: number;
  onAction: (a: 'draw_now' | 'new_round') => void;
}) {
  const { t } = useTranslation();
  const [showEntries, setShowEntries] = useState(false);
  const status =
    draw.status === 'open'
      ? t('admin.rewards.status.open', { joined: draw.joined, min: draw.min })
      : draw.status === 'counting'
        ? t('admin.rewards.status.counting', {
            joined: draw.joined,
            clock: formatClock(Date.parse(draw.draw_at ?? '') - now),
          })
        : draw.status === 'drawn'
          ? t('admin.rewards.status.drawn', {
              date: draw.drawn_at ? formatDateTime(draw.drawn_at) : '',
            })
          : t('admin.rewards.status.cancelled');
  return (
    <div className="mt-2 flex flex-col gap-1.5 border-s-2 border-line ps-3 text-sm">
      <p className="font-semibold">🎡 {status}</p>
      {draw.winners_full.map((w) => (
        <p key={w.rank} className="text-xs">
          {t('admin.rewards.winner', { rank: w.rank, name: w.name })} <bdi dir="ltr">{w.phone}</bdi>
          {w.code ? ` • ${t('admin.rewards.code', { code: w.code })}` : ''} •{' '}
          <span className={w.claimed ? 'text-ok' : 'text-sub'}>
            {w.claimed ? t('admin.rewards.claimed') : t('admin.rewards.notClaimed')}
          </span>
        </p>
      ))}
      <div className="flex flex-wrap gap-1.5">
        {draw.status === 'open' || draw.status === 'counting' ? (
          <Button onClick={() => onAction('draw_now')}>{t('admin.rewards.drawNow')}</Button>
        ) : null}
        <Button onClick={() => onAction('new_round')}>{t('admin.rewards.newRound')}</Button>
        <Button aria-expanded={showEntries} onClick={() => setShowEntries((v) => !v)}>
          {t('admin.rewards.entries', { count: draw.entries.length })}
        </Button>
      </div>
      {showEntries ? (
        <ol className="max-h-52 overflow-y-auto text-xs">
          {draw.entries.map((e, i) => (
            <li key={e.phone}>
              {i + 1}. {e.name}{' '}
              <bdi dir="ltr" className="text-sub">
                {e.phone}
              </bdi>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** Rewards with their draw settings, secret codes and live round status (HANDOFF §5). */
/** Rewards proposed by members with the «إنشاء جوايز» role, waiting for the admin. */
function RewardRequests({ owners }: { owners: Record<string, OwnerInfo> }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'reward-requests'], queryFn: listRewardRequests });
  const [rejecting, setRejecting] = useState<RewardRequestRow | null>(null);
  const [reason, setReason] = useState('');
  const review = useAdminMutation(
    (v: { id: string; approve: boolean; note?: string }) =>
      reviewRewardRequest(v.id, v.approve, v.note),
    (v) => (v.approve ? t('admin.review.approved') : t('admin.review.rejected')),
  );
  const pending = (q.data ?? []).filter((r) => r.status === 'pending');
  if (!pending.length) return null;
  return (
    <section className="mb-4 rounded-chip bg-gold-soft/60 p-3">
      <h3 className="mb-1 font-bold">{t('admin.review.requests')}</h3>
      <p className="mb-2 text-sm text-sub">
        {t('admin.review.pendingRewards', { count: pending.length })}
      </p>
      <ul className="divide-y divide-line">
        {pending.map((r) => {
          const owner = owners[r.owner_phone];
          return (
            <li key={r.id} className="flex flex-col gap-1 py-2.5">
              <p className="font-bold">{r.title}</p>
              {r.reward_id ? (
                <p className="text-xs font-semibold text-gold-ink">{t('admin.review.editTag')}</p>
              ) : null}
              <p className="text-xs text-sub">
                {t('admin.review.by', {
                  name: owner?.name ?? '',
                  governorate: owner?.governorate || '—',
                })}{' '}
                <bdi dir="ltr" className="tabular-nums">
                  {r.owner_phone}
                </bdi>
              </p>
              <p className="text-xs text-sub">
                {t('rewards.points', { count: r.points })} • {t('admin.rewards.min')}:{' '}
                {r.min_participants} • {t('admin.rewards.winners')}: {r.winners_count} •{' '}
                {t('admin.rewards.countdownShort')}: {formatCountdownLength(t, r.countdown_minutes)}{' '}
                {r.live_only ? <LiveOnlyChip /> : null}
              </p>
              {r.description ? <p className="text-sm">{r.description}</p> : null}
              <div className="mt-1 flex gap-2">
                <Button
                  variant="primary"
                  disabled={review.isPending}
                  onClick={() => review.mutate({ id: r.id, approve: true })}
                >
                  {t('admin.review.approve')}
                </Button>
                <Button
                  variant="danger"
                  onClick={() => {
                    setReason('');
                    setRejecting(r);
                  }}
                >
                  {t('admin.review.reject')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <ConfirmSheet
        open={rejecting !== null}
        danger
        title={t('admin.review.rejectTitle', { title: rejecting?.title ?? '' })}
        body={t('admin.review.rejectBody')}
        confirmLabel={t('admin.review.reject')}
        busy={review.isPending}
        onClose={() => setRejecting(null)}
        onConfirm={() => {
          if (rejecting)
            review.mutate(
              { id: rejecting.id, approve: false, note: reason },
              { onSuccess: () => setRejecting(null) },
            );
        }}
      >
        <TextField
          label={t('admin.review.reason')}
          maxLength={200}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </ConfirmSheet>
    </section>
  );
}

export function RewardsSection() {
  const { t } = useTranslation();
  const rewards = useQuery({ queryKey: ['admin', 'rewards'], queryFn: listRewardsAdmin });
  const draws = useQuery({
    queryKey: ['admin', 'draws'],
    queryFn: getAdminDraws,
    refetchInterval: 15_000,
  });
  const now = useServerNow(draws.data?.clockOffset ?? 0);
  const [form, setForm] = useState<{ reward: RewardRow | null } | null>(null);
  const [deleting, setDeleting] = useState<RewardRow | null>(null);
  const [action, setAction] = useState<{
    reward: RewardRow;
    action: 'draw_now' | 'new_round';
  } | null>(null);
  const list = rewards.data ?? [];
  const requests = useQuery({
    queryKey: ['admin', 'reward-requests'],
    queryFn: listRewardRequests,
  });
  const ownerPhones = [
    ...list.flatMap((r) => (r.owner_phone ? [r.owner_phone] : [])),
    ...(requests.data ?? []).map((r) => r.owner_phone),
  ];
  const owners = useQuery({
    queryKey: ['admin', 'owners', ownerPhones],
    queryFn: () => getOwners(ownerPhones),
    enabled: ownerPhones.length > 0,
  });
  const drawFor = (id: string) => draws.data?.items.find((d) => d.reward_id === id);

  const remove = useAdminMutation((id: string) => deleteReward(id), t('admin.rewards.deleted'));
  const act = useAdminMutation(
    (v: { id: string; action: 'draw_now' | 'new_round' }) => drawAction(v.id, v.action),
    (v) => (v.action === 'draw_now' ? t('admin.rewards.drawn') : t('admin.rewards.newRoundDone')),
  );

  return (
    <div className="ps-4 pe-4 py-4">
      <RewardRequests owners={owners.data ?? {}} />
      <div className="mb-3 flex justify-end">
        <Button variant="primary" onClick={() => setForm({ reward: null })}>
          {t('admin.rewards.new')}
        </Button>
      </div>
      {list.length ? (
        <ul className="divide-y divide-line">
          {list.map((r) => {
            const draw = drawFor(r.id);
            return (
              <li key={r.id} className="py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold">{r.title}</p>
                    {r.owner_phone ? (
                      <p className="text-xs text-sub">
                        {t('admin.review.owner')}: {owners.data?.[r.owner_phone]?.name ?? ''}{' '}
                        <bdi dir="ltr" className="tabular-nums">
                          {r.owner_phone}
                        </bdi>
                        {owners.data?.[r.owner_phone]?.governorate
                          ? ` • ${owners.data[r.owner_phone]?.governorate ?? ''}`
                          : ''}
                      </p>
                    ) : null}
                    <p className="text-xs text-sub">
                      {t('rewards.points', { count: r.points })} •{' '}
                      {r.winners_count > 1
                        ? t('rewards.winnersMany', { count: r.winners_count })
                        : t('rewards.winnersOne')}{' '}
                      • {t('admin.rewards.min')}: {r.min_participants} •{' '}
                      {t('admin.rewards.countdownShort')}:{' '}
                      {formatCountdownLength(t, r.countdown_minutes)}
                      {r.sponsor_name
                        ? ` • ${t('rewards.sponsor', { name: r.sponsor_name })}`
                        : ''}{' '}
                      {r.live_only ? <LiveOnlyChip /> : null}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button onClick={() => setForm({ reward: r })}>
                      {t('admin.rewards.edit')}
                    </Button>
                    <Button variant="danger" onClick={() => setDeleting(r)}>
                      {t('admin.rewards.delete')}
                    </Button>
                  </div>
                </div>
                {draw ? (
                  <DrawBlock
                    draw={draw}
                    now={now}
                    onAction={(a) => setAction({ reward: r, action: a })}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : rewards.isFetched ? (
        <p className="py-8 text-center text-sm text-sub">{t('admin.rewards.empty')}</p>
      ) : null}

      <Sheet
        open={form !== null}
        onOpenChange={(o) => !o && setForm(null)}
        title={form?.reward ? t('admin.rewards.edit') : t('admin.rewards.new')}
      >
        {form ? (
          <RewardForm
            key={form.reward?.id ?? 'new'}
            reward={form.reward}
            draw={form.reward ? drawFor(form.reward.id) : undefined}
            nextSort={Math.max(0, ...list.map((r) => r.sort_order)) + 1}
            onDone={() => setForm(null)}
          />
        ) : null}
      </Sheet>
      <ConfirmSheet
        open={deleting !== null}
        danger
        title={t('admin.rewards.deleteTitle', { title: deleting?.title ?? '' })}
        body={t('admin.rewards.deleteBody')}
        confirmLabel={t('admin.rewards.delete')}
        busy={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) });
        }}
      />
      <ConfirmSheet
        open={action !== null}
        title={
          action?.action === 'draw_now'
            ? t('admin.rewards.drawNowTitle')
            : t('admin.rewards.newRoundTitle')
        }
        body={
          action?.action === 'draw_now'
            ? t('admin.rewards.drawNowBody')
            : t('admin.rewards.newRoundBody')
        }
        confirmLabel={
          action?.action === 'draw_now' ? t('admin.rewards.drawNow') : t('admin.rewards.newRound')
        }
        busy={act.isPending}
        onClose={() => setAction(null)}
        onConfirm={() => {
          if (action)
            act.mutate(
              { id: action.reward.id, action: action.action },
              { onSuccess: () => setAction(null) },
            );
        }}
      />
    </div>
  );
}
