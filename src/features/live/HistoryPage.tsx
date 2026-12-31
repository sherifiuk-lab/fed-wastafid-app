import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useBack } from '@/features/shell/scrollMemory';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { getLiveSummary, getMyLiveActivity, getMyLives } from '@/api/live';
import { Button } from '@/components/ui/Button';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace, MemberLink } from '@/features/follows/MemberFace';
import { formatDateTime } from '@/features/rewards/format';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { GiftFans } from './GiftFans';
import { LiveTabs } from './LiveLinks';
import { REACTIONS } from './reactions';

function Page({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation();
  const back = useBack();
  return (
    <div className="flex min-h-[70vh] flex-col bg-surface">
      <header className="flex items-center gap-2 border-b border-line px-2 py-2">
        <button
          type="button"
          aria-label={t('member.back')}
          onClick={back}
          className="grid size-11 place-items-center rounded-full text-2xl hover:bg-chip"
        >
          ›
        </button>
        <h1 className="min-w-0 truncate text-lg font-extrabold">{title}</h1>
      </header>
      {children}
    </div>
  );
}

/** Loading, the error, or nothing yet. */
function Note({ children }: { children: ReactNode }) {
  return <p className="px-4 py-10 text-center text-sm text-sub">{children}</p>;
}

function Numbers({ items }: { items: (readonly [string, number | string])[] }) {
  return (
    <dl className="grid grid-cols-3 gap-2">
      {items.map(([label, n]) => (
        <div
          key={label}
          className="flex flex-col-reverse justify-end rounded-2xl bg-chip px-3 py-2.5"
        >
          <dt className="text-xs text-ink">{label}</dt>
          <dd className="text-xl font-extrabold tabular-nums">
            {typeof n === 'number' ? formatCount(n) : n}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const minutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));

/** «بثوثي»: what each of my broadcasts did. */
export function MyLivesPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const q = useQuery({
    queryKey: ['live', 'mine', phone],
    queryFn: () => getMyLives(phone),
    enabled: Boolean(phone),
  });
  return (
    <Page title={t('live.mine')}>
      <LiveTabs on="mine" />
      {!phone ? (
        <Note>{t('member.signIn')}</Note>
      ) : q.isPending ? (
        <Note>{t('common.loading')}</Note>
      ) : q.isError ? (
        <Note>{errorText(q.error)}</Note>
      ) : q.data.length === 0 ? (
        <Note>{t('live.mineNone')}</Note>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {q.data.map((s) => (
            <li key={s.id}>
              <Link
                to={`/my-lives/${s.id}`}
                className="flex items-center gap-3 px-4 py-3 hover:bg-chip"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-extrabold">
                    {s.title || t('live.noTitle')}
                  </span>
                  <span className="block text-xs text-sub">
                    {t('live.when', { date: formatDateTime(s.started_at), n: minutes(s.seconds) })}
                  </span>
                  <span className="block text-sm">
                    {[
                      t('live.sumViewers', { n: formatCount(s.viewers) }),
                      t('live.sumTaps', { n: formatCount(s.taps) }),
                      s.sold > 0 && t('live.sumSold', { n: formatCount(s.sold) }),
                    ]
                      .filter(Boolean)
                      .join('، ')}
                  </span>
                  {s.winners.map((w, i) => (
                    <span key={i} className="block text-sm font-bold text-gold-ink">
                      {t(w.names.length > 1 ? 'live.wonLines' : 'live.wonLine', {
                        name: w.names.join('، '),
                        title: w.title,
                      })}
                    </span>
                  ))}
                </span>
                <span aria-hidden className="text-2xl text-sub">
                  ‹
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

const FEW = 5;

/** A list that starts with its first few. */
function Part<T>({
  title,
  items,
  row,
}: {
  title: string;
  items: readonly T[];
  row: (item: T, i: number) => ReactNode;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2 className="pb-1 font-extrabold">{title}</h2>
      <ul className="flex flex-col divide-y divide-line">
        {(all ? items : items.slice(0, FEW)).map(row)}
      </ul>
      {!all && items.length > FEW ? (
        <Button
          size="lg"
          className="mt-2 w-full"
          onClick={() => {
            setAll(true);
          }}
        >
          {t('live.showAll', { n: formatCount(items.length) })}
        </Button>
      ) : null}
    </section>
  );
}

/** One of them, whole. */
export function LiveSummaryPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const { id = '' } = useParams();
  const phone = useSession((s) => s.account?.phone ?? '');
  const [gifting, setGifting] = useState(false);
  const q = useQuery({
    queryKey: ['live', 'summary', phone, id],
    queryFn: () => getLiveSummary(phone, id),
    enabled: Boolean(phone),
  });
  const d = q.data;
  return (
    <Page title={d?.title || t('live.summary')}>
      {!phone ? (
        <Note>{t('member.signIn')}</Note>
      ) : q.isPending ? (
        <Note>{t('common.loading')}</Note>
      ) : !d ? (
        <Note>{errorText(q.error)}</Note>
      ) : (
        <div className="flex flex-col gap-6 px-4 py-4">
          <p className="text-sm text-sub">
            {t('live.when', { date: formatDateTime(d.started_at), n: minutes(d.seconds) })}
          </p>
          <Numbers
            items={[
              [t('live.watched'), d.viewers],
              [t('live.peakLabel'), d.peak],
              [t('live.taps'), d.taps],
              [t('live.commentsLabel'), d.comments_n],
              [t('live.soldLabel'), d.sold],
              [t('live.talkedLabel'), d.talked.length],
            ]}
          />
          {d.taps > 0 ? (
            <ul
              aria-label={t('live.byKind')}
              className="flex justify-around rounded-2xl bg-chip py-3"
            >
              {REACTIONS.map((r) => (
                <li
                  key={r.kind}
                  className="flex flex-col items-center text-sm font-bold tabular-nums"
                >
                  <span aria-hidden className="text-2xl">
                    {r.icon}
                  </span>
                  <span className="sr-only">{t(`live.reacts.${r.kind}`)}</span>
                  {formatCount(d.reactions[r.kind] ?? 0)}
                </li>
              ))}
            </ul>
          ) : null}
          <Part
            title={t('live.winners')}
            items={d.winners}
            row={(w, i) => (
              <li key={i} className="py-2 font-bold">
                {t(w.names.length > 1 ? 'live.wonLines' : 'live.wonLine', {
                  name: w.names.join('، '),
                  title: w.title,
                })}
              </li>
            )}
          />
          {d.can_gift && d.fans.length > 0 ? (
            <Button
              size="lg"
              variant="gold"
              onClick={() => {
                setGifting(true);
              }}
            >
              {t('live.fanGift')}
            </Button>
          ) : null}
          <Part
            title={t('live.fans')}
            items={d.fans}
            row={(f, i) => (
              <li key={f.id} className="flex min-h-13 items-center gap-3 text-sm font-bold">
                <span className="w-6 text-sub tabular-nums">{i + 1}</span>
                <MemberFace card={f} size={36} />
                <MemberLink id={f.id} className="min-w-0 flex-1 truncate">
                  {f.name}
                </MemberLink>
                <span className="tabular-nums">
                  {t('live.sumTaps', { n: formatCount(f.taps) })}
                </span>
              </li>
            )}
          />
          <Part
            title={t('live.sales')}
            items={d.sales}
            row={(s) => (
              <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{s.name}</b>
                  <span className="block truncate text-sub">{s.coupon}</span>
                </span>
                <span className="shrink-0 text-end">
                  <b className="block">
                    {s.gift ? t('live.saleGift') : t('live.pointsN', { n: formatCount(s.points) })}
                  </b>
                  <span className="block text-xs text-sub">
                    {s.used ? t('live.saleUsed') : t('live.saleWaiting')}
                  </span>
                </span>
              </li>
            )}
          />
          <Part
            title={t('live.pollsTitle')}
            items={d.polls}
            row={(p, i) => (
              <li key={i} className="py-2 text-sm">
                <b dir="auto">{p.question}</b>
                {p.options.map((o, k) => (
                  <span key={k} className="flex justify-between gap-3">
                    <span dir="auto" className="min-w-0 break-words">
                      {o}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {t('live.pollVotes', { n: formatCount(p.votes[k] ?? 0) })}
                    </span>
                  </span>
                ))}
              </li>
            )}
          />
          <Part
            title={t('live.talkedTitle')}
            items={d.talked}
            row={(name, i) => (
              <li key={i} className="py-2 text-sm font-bold">
                {name}
              </li>
            )}
          />
          <Part
            title={t('live.comments')}
            items={d.comments}
            row={(c) => (
              <li key={c.id} className="py-2 text-sm">
                <b>{c.name}</b>
                <span dir="auto" className="block break-words">
                  {c.body}
                </span>
              </li>
            )}
          />
        </div>
      )}
      <GiftFans
        id={id}
        open={gifting}
        onClose={() => {
          setGifting(false);
        }}
        onDone={() => void q.refetch()}
      />
    </Page>
  );
}

/** «نشاطي في البث»: the broadcasts I watched and what I got there. */
export function LiveActivityPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const q = useQuery({
    queryKey: ['live', 'activity', phone],
    queryFn: () => getMyLiveActivity(phone),
    enabled: Boolean(phone),
  });
  const d = q.data;
  return (
    <Page title={t('live.activity')}>
      <LiveTabs on="activity" />
      {!phone ? (
        <Note>{t('member.signIn')}</Note>
      ) : q.isPending ? (
        <Note>{t('common.loading')}</Note>
      ) : !d ? (
        <Note>{errorText(q.error)}</Note>
      ) : d.items.length === 0 ? (
        <Note>{t('live.activityNone')}</Note>
      ) : (
        <>
          <div className="p-4">
            <Numbers
              items={[
                [t('live.attended'), d.streams],
                [t('live.taps'), d.taps],
                [t('live.pointsLabel'), d.points],
              ]}
            />
          </div>
          <ul className="flex flex-col divide-y divide-line border-t border-line">
            {d.items.map((s) => (
              <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                <MemberFace card={s.host} size={44} />
                <div className="min-w-0 flex-1 text-sm">
                  <MemberLink id={s.host.id} className="block truncate text-base font-extrabold">
                    {s.host.name}
                  </MemberLink>
                  {s.title ? <p className="truncate">{s.title}</p> : null}
                  <p className="text-xs text-sub">
                    {t('live.when', { date: formatDateTime(s.at), n: minutes(s.seconds) })}
                  </p>
                  <p>
                    {[
                      t('live.sumTaps', { n: formatCount(s.taps) }),
                      s.points > 0 && t('live.pointsN', { n: formatCount(s.points) }),
                    ]
                      .filter(Boolean)
                      .join('، ')}
                  </p>
                  {s.won.map((x, i) => (
                    <p key={i} className="font-bold text-gold-ink">
                      {t('live.iWon', { title: x })}
                    </p>
                  ))}
                  {s.coupons.map((x, i) => (
                    <p key={i} className="font-bold">
                      {t('live.iTook', { title: x })}
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Page>
  );
}
