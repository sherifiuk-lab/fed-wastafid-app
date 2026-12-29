import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MemberFace } from '@/features/follows/MemberFace';
import { useLiveNow } from './useLive';

/** Above «حالات»: who is live now, and «ابدأ بث مباشر» for who may. Nothing for anyone else. */
export function LiveRow() {
  const { t } = useTranslation();
  const { data } = useLiveNow();
  if (!data || (!data.can_host && data.streams.length === 0)) return null;
  return (
    <section
      aria-label={t('live.label')}
      className="flex gap-2 overflow-x-auto border-b border-line bg-surface px-3 py-2.5 [scrollbar-width:none]"
    >
      {data.streams.map((s) => (
        <Link
          key={s.id}
          to={`/live/${s.id}`}
          aria-label={t('live.open', { name: s.host.name, n: s.viewers })}
          className="flex h-14 max-w-64 shrink-0 items-center gap-2 rounded-2xl bg-chip ps-2 pe-3 ring-2 ring-[#d6002b] ring-inset hover:bg-chip-hover"
        >
          <MemberFace card={s.host} size={38} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-extrabold">{s.host.name}</span>
            <span className="flex items-center gap-1.5 text-xs">
              <b className="rounded bg-[#d6002b] px-1.5 text-white">{t('live.badge')}</b>
              <span className="truncate text-sub">
                {s.title || t('live.viewers', { n: s.viewers })}
              </span>
            </span>
          </span>
        </Link>
      ))}
      {data.can_host ? (
        <Link
          to="/live/new"
          className="flex h-14 shrink-0 items-center gap-2 rounded-2xl bg-chip px-4 text-sm font-extrabold hover:bg-chip-hover"
        >
          <span aria-hidden>🎥</span>
          {t('live.start')}
        </Link>
      ) : null}
    </section>
  );
}
