import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getFraudSignals } from '@/api/admin';
import { formatCount } from '@/lib/format';

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);

function SignalList({
  title,
  hint,
  rows,
  line,
}: {
  title: string;
  hint: string;
  rows: Row[];
  line: (r: Row) => string;
}) {
  const { t } = useTranslation();
  return (
    <section className="py-4">
      <h3 className="font-bold">
        {title}{' '}
        <span className={rows.length ? 'text-danger' : 'text-ok'}>
          ({formatCount(rows.length)})
        </span>
      </h3>
      <p className="mb-2 text-xs text-sub">{hint}</p>
      {rows.length ? (
        <ul className="divide-y divide-line">
          {rows.map((r, i) => {
            const phone = str(r.phone);
            return (
              <li key={`${phone}-${String(i)}`} className="flex items-center gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  {phone ? (
                    <>
                      <span className="font-semibold">{str(r.name) || '—'}</span>{' '}
                      <bdi dir="ltr" className="text-sub tabular-nums">
                        {phone}
                      </bdi>
                      {' • '}
                    </>
                  ) : null}
                  {line(r)}
                </span>
                {phone ? (
                  <Link
                    to={`/admin/registered?q=${encodeURIComponent(phone)}`}
                    className="shrink-0 font-semibold underline-offset-2 hover:underline"
                  >
                    {t('admin.fraud.open')}
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-sub">{t('admin.fraud.clean')}</p>
      )}
    </section>
  );
}

/** Accounts that look like they game the points, for the admin to review (and ban if needed). */
export function FraudSection() {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'fraud'], queryFn: getFraudSignals });
  if (!q.data) return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  const s = q.data;
  return (
    <div className="divide-y divide-line ps-4 pe-4">
      <p className="py-3 text-sm text-sub">{t('admin.fraud.intro')}</p>
      <SignalList
        title={t('admin.fraud.sameNetwork')}
        hint={t('admin.fraud.sameNetworkHint')}
        rows={s.same_network_signups}
        line={(r) => t('admin.fraud.signups', { count: num(r.count) })}
      />
      <SignalList
        title={t('admin.fraud.unanswered')}
        hint={t('admin.fraud.unansweredHint')}
        rows={s.unanswered_contacts}
        line={(r) => t('admin.fraud.sent', { sent: num(r.sent), registered: num(r.registered) })}
      />
      <SignalList
        title={t('admin.fraud.capped')}
        hint={t('admin.fraud.cappedHint')}
        rows={s.capped_often}
        line={(r) => t('admin.fraud.days', { count: num(r.days) })}
      />
      <SignalList
        title={t('admin.fraud.networks')}
        hint={t('admin.fraud.networksHint')}
        rows={s.busy_networks}
        line={(r) => t('admin.fraud.accounts', { count: num(r.accounts), network: str(r.network) })}
      />
    </div>
  );
}
