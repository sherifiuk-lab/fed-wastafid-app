import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { cn } from '@/components/ui/cn';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { Clock, Meter } from './LevelBits';
import { useMyLevel } from './queries';
import { useLevelLive, useLiveSeconds } from './tracker';

const DAY = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('ar-EG', { weekday: 'short' });

/** «مستواك»: like the creator levels on the big apps, from real time in the app and on ads. */
export function LevelPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phone = useSession((s) => s.account?.phone);
  const q = useMyLevel();
  const live = useLevelLive();
  const extra = useLiveSeconds();
  if (!phone) return <p className="py-10 text-center text-sm text-sub">{t('member.signIn')}</p>;
  const d = q.data;
  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (!d) return <p className="py-10 text-center text-sm text-sub">{t('levels.unavailable')}</p>;

  // What the server has plus what this device counted since the last ping (up to the caps).
  const todayApp = d.today.app + extra.app;
  const todayAd = d.today.ad + extra.ad;
  const tickApp = extra.counting && todayApp < d.app_cap;
  const tickAd = tickApp && extra.ad > 0 && todayAd < d.ad_cap;
  // The 30 days in seconds (older servers only send hours, rounded to 6 minutes).
  const totalS = (d.seconds ?? d.hours * 3600) + extra.level;
  const adS = (d.ad_seconds ?? d.ad_hours * 3600) + extra.ad;
  const next = d.next;
  const max = Math.max(60, ...d.week.map((w) => w.app));

  return (
    <div className="flex flex-col bg-canvas pb-6">
      <header className="flex items-center gap-2 bg-surface px-2 py-2">
        <button
          type="button"
          aria-label={t('member.back')}
          onClick={() => void navigate(-1)}
          className="grid size-10 place-items-center rounded-full text-2xl hover:bg-chip"
        >
          ›
        </button>
        <h1 className="text-lg font-extrabold">{t('levels.title')}</h1>
      </header>

      {!d.enabled ? (
        <p className="m-4 rounded-chip bg-gold-soft p-3 text-sm font-bold text-gold-ink">
          {t('levels.paused')}
        </p>
      ) : null}
      {live.blocked ? (
        <p
          role="alert"
          className="m-4 rounded-chip bg-gold-soft p-3 text-sm font-bold text-gold-ink"
        >
          {live.blocked === 'other_device' ? t('levels.otherDevice') : t('levels.sharedDevice')}
        </p>
      ) : null}

      <section className="bg-gradient-to-b from-brand to-brand-dark px-4 pt-6 pb-8 text-center text-white">
        <span
          aria-hidden
          className="mx-auto grid size-24 place-items-center rounded-full bg-white/15 text-5xl ring-4 ring-gold"
        >
          {d.level?.emoji ?? '🌱'}
        </span>
        <h2 className="mt-3 text-2xl font-extrabold">
          {t('levels.levelN', { n: formatCount(d.level?.level ?? 1), name: d.level?.name ?? '' })}
        </h2>
        <p className="mt-1 text-sm opacity-90">{t('levels.window')}</p>
        <dl className="mt-5 grid grid-cols-3 overflow-hidden rounded-sheet bg-white/10 text-center">
          {[
            { k: 'hours' as const, v: <Clock seconds={totalS} ticking={tickApp} /> },
            { k: 'adHours' as const, v: <Clock seconds={adS} ticking={tickAd} /> },
            { k: 'followers' as const, v: formatCount(d.followers) },
          ].map((s) => (
            <div key={s.k} className="flex flex-col-reverse gap-0.5 py-3">
              <dt className="text-[11px] opacity-90">{t(`levels.stats.${s.k}`)}</dt>
              <dd className="text-lg font-extrabold tabular-nums">{s.v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="-mt-4 mx-3 rounded-sheet bg-surface p-4 shadow-sm">
        {next ? (
          <>
            <h3 className="text-base font-extrabold">
              {t('levels.nextTitle', { emoji: next.emoji, name: next.name })}
            </h3>
            <div className="mt-3 flex flex-col gap-3">
              <Meter
                label={t('levels.meter.hours')}
                value={totalS / 3600}
                goal={next.min_hours}
                text={
                  <>
                    <Clock seconds={totalS} ticking={tickApp} />{' '}
                    {t('levels.ofGoalHours', { goal: formatCount(next.min_hours) })}
                  </>
                }
              />
              <Meter
                label={t('levels.meter.followers')}
                value={d.followers}
                goal={next.min_followers}
                tone="read"
                text={t('levels.ofN', {
                  v: formatCount(d.followers),
                  goal: formatCount(next.min_followers),
                })}
              />
            </div>
          </>
        ) : (
          <p className="text-center text-base font-extrabold">{t('levels.top')} 👑</p>
        )}
      </section>

      <section className="mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm">
        <h3 className="text-base font-extrabold">{t('levels.today')}</h3>
        <div className="mt-3 flex flex-col gap-3">
          <Meter
            label={t('levels.meter.app')}
            value={todayApp}
            goal={d.app_cap}
            text={
              <>
                <Clock seconds={todayApp} ticking={tickApp} /> / <Clock seconds={d.app_cap} />
              </>
            }
          />
          <Meter
            label={t('levels.meter.ads')}
            value={todayAd}
            goal={d.ad_cap}
            tone="gold"
            text={
              <>
                <Clock seconds={todayAd} ticking={tickAd} /> / <Clock seconds={d.ad_cap} />
              </>
            }
          />
        </div>
        <p className="mt-3 text-xs text-sub">{t('levels.capHint')}</p>

        <h4 className="mt-5 text-sm font-bold">{t('levels.week')}</h4>
        <ol
          aria-label={t('levels.week')}
          className="mt-2 flex h-32 items-end justify-between gap-1.5"
        >
          {d.week.map((w) => (
            <li
              key={w.day}
              aria-label={`${DAY(w.day)}: ${String(Math.round(w.app / 60))} / ${String(Math.round(w.ad / 60))}`}
              className="flex h-full flex-1 flex-col items-center justify-end gap-1"
            >
              <span className="flex w-full max-w-7 flex-1 flex-col justify-end overflow-hidden rounded-t-md bg-chip">
                <span
                  className="w-full bg-brand"
                  style={{ height: `${String(((w.app - w.ad) / max) * 100)}%` }}
                />
                <span
                  className="w-full bg-read"
                  style={{ height: `${String((w.ad / max) * 100)}%` }}
                />
              </span>
              <span className="text-[10px] text-sub">{DAY(w.day)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 flex gap-4 text-xs text-sub">
          <span className="flex items-center gap-1">
            <span aria-hidden className="size-2.5 rounded-sm bg-brand" />
            {t('levels.legend.app')}
          </span>
          <span className="flex items-center gap-1">
            <span aria-hidden className="size-2.5 rounded-sm bg-gold" />
            {t('levels.legend.ads')}
          </span>
        </p>
      </section>

      <section className="mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm">
        <h3 className="text-base font-extrabold">{t('levels.ladder')}</h3>
        <ol className="mt-2 divide-y divide-line">
          {d.levels.map((l) => {
            const reached = (d.level?.level ?? 0) >= l.level;
            const current = d.level?.level === l.level;
            return (
              <li
                key={l.level}
                className={cn(
                  'flex items-center gap-3 py-2.5',
                  current && '-mx-2 rounded-chip bg-gold-soft px-2',
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    'grid size-11 shrink-0 place-items-center rounded-full text-2xl',
                    reached ? 'bg-read-soft' : 'bg-chip grayscale',
                  )}
                >
                  {l.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">
                    {t('levels.levelN', { n: formatCount(l.level), name: l.name })}
                  </span>
                  <span className="block text-xs text-sub">
                    {l.min_hours === 0 && l.min_followers === 0
                      ? t('levels.start')
                      : t('levels.needs', {
                          h: formatCount(l.min_hours),
                          f: formatCount(l.min_followers),
                        })}
                  </span>
                </span>
                {current ? (
                  <span className="rounded-pill bg-brand px-2.5 py-0.5 text-xs font-extrabold text-white">
                    {t('levels.you')}
                  </span>
                ) : reached ? (
                  <span className="text-lg text-read" aria-label={t('levels.reached')}>
                    ✓
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      <details className="mx-3 mt-3 rounded-sheet bg-surface p-4 shadow-sm">
        <summary className="cursor-pointer text-base font-extrabold">
          {t('levels.how.title')}
        </summary>
        <ul className="mt-2 list-disc space-y-1.5 ps-5 text-sm text-sub">
          {(['touch', 'ads', 'double', 'cap', 'device', 'window'] as const).map((k) => (
            <li key={k}>{t(`levels.how.${k}`)}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
