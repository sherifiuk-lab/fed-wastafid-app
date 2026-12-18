import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { PointSource, PointSourceState } from '@/api/pointsSources';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { formatCount } from '@/lib/format';
import { SOURCE_ROUTE, usePointsOff, usePointsSources } from './sources';

function SourceRow({ s, onGo }: { s: PointSourceState; onGo: (to: string) => void }) {
  const { t } = useTranslation();
  const to = SOURCE_ROUTE[s.key];
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">{t(`points.earn.${s.key}`)}</span>
        <span className="block text-xs text-sub">
          {to ? t('points.earn.each', { n: formatCount(s.points) }) : t('points.earn.auto')}
        </span>
      </span>
      {to ? (
        <Button
          variant="secondary"
          onClick={() => {
            onGo(to);
          }}
        >
          {t('points.earn.go')}
        </Button>
      ) : null}
    </li>
  );
}

/** The sources that pay now, with a button to each one inside the app. */
function OpenSources({ except, onGo }: { except?: PointSource; onGo: (to: string) => void }) {
  const { t } = useTranslation();
  const { data } = usePointsSources();
  const open = (data ?? []).filter((s) => s.on && s.points > 0 && s.key !== except);
  if (!open.length) return <p className="py-3 text-sm text-sub">{t('points.earn.none')}</p>;
  // The ones with a page first: those are the ones the member can act on now.
  const sorted = [...open].sort(
    (a, b) => Number(Boolean(SOURCE_ROUTE[b.key])) - Number(Boolean(SOURCE_ROUTE[a.key])),
  );
  return (
    <ul className="divide-y divide-line">
      {sorted.map((s) => (
        <SourceRow key={s.key} s={s} onGo={onGo} />
      ))}
    </ul>
  );
}

/** «النقاط من … متوقفة دلوقتي»: mounted once in the shell. */
export function PointsOffSheet() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const source = usePointsOff((s) => s.source);
  const close = () => {
    usePointsOff.setState({ source: null });
  };
  return (
    <Sheet
      open={source !== null}
      onOpenChange={(o) => {
        if (!o) close();
      }}
      title={source ? t('points.off.title', { source: t(`points.earn.${source}`) }) : ''}
      description={t('points.off.body')}
    >
      <OpenSources
        {...(source ? { except: source } : {})}
        onGo={(to) => {
          close();
          void navigate(to);
        }}
      />
    </Sheet>
  );
}

/** «اجمع نقاط من»: on «نقاطي». */
export function EarnPointsCard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // Older servers have no list: show nothing rather than «no sources».
  if (!usePointsSources().data?.length) return null;
  return (
    <section className="rounded-chip bg-chip p-4">
      <h3 className="text-sm font-bold">{t('points.earn.title')}</h3>
      <OpenSources
        onGo={(to) => {
          void navigate(to);
        }}
      />
    </section>
  );
}
