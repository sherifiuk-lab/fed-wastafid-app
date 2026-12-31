import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MemberFace, MemberLink } from '@/features/follows/MemberFace';
import { PlanCard } from './PlanCard';
import { useShareLive } from './shareLive';
import { useLiveNow } from './useLive';

/** Who is live now, then the announced broadcasts, as posts at the very top of «خواطر», above the pinned ones. */
export function LivePosts() {
  const { t } = useTranslation();
  const now = useLiveNow().data;
  const streams = now?.streams ?? [];
  const plans = now?.plans ?? [];
  const share = useShareLive();
  if (streams.length + plans.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 pt-2">
      {streams.map((s) => (
        <article
          key={s.id}
          aria-label={t('live.of', { name: s.host.name })}
          className="border-y border-line bg-surface"
        >
          <header className="flex items-center gap-3 px-4 py-3">
            <MemberLink id={s.host.id} label={s.host.name}>
              <span className="block rounded-full border-[3px] border-[#d6002b] p-[2px]">
                <MemberFace card={s.host} size={40} />
              </span>
            </MemberLink>
            <div className="min-w-0 flex-1">
              <MemberLink id={s.host.id} className="block truncate font-extrabold">
                {s.host.name}
              </MemberLink>
              <p className="text-[13px] font-bold text-danger">{t('live.now')}</p>
            </div>
          </header>
          {s.title ? <p className="px-4 pb-3 font-bold break-words">{s.title}</p> : null}
          <Link
            to={`/live/${s.id}`}
            className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-[radial-gradient(circle_at_50%_40%,var(--color-photo-a),var(--color-photo-b)_75%)] text-white"
          >
            {s.host.avatar ? (
              <img
                src={s.host.avatar}
                alt=""
                className="absolute inset-0 size-full scale-110 object-cover opacity-40 blur-md"
              />
            ) : null}
            <span aria-hidden className="relative rounded-full bg-[#ff0033] p-1">
              <span className="block rounded-full border-2 border-photo-b">
                <MemberFace card={s.host} size={96} />
              </span>
            </span>
            <span className="absolute start-3 top-3 rounded bg-black/70 px-2 py-1 text-xs font-extrabold">
              {t('live.viewers', { n: s.viewers })}
            </span>
            <span className="absolute bottom-4 rounded-pill bg-[#d6002b] px-5 py-2.5 font-extrabold">
              {t('live.watch')}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => void share({ id: s.id, title: s.title, name: s.host.name })}
            className="h-12 w-full text-sm font-extrabold hover:bg-chip-hover"
          >
            <span aria-hidden>↗ </span>
            {t('live.share')}
          </button>
        </article>
      ))}
      {plans.map((p) => (
        <PlanCard key={p.id} plan={p} />
      ))}
    </div>
  );
}
