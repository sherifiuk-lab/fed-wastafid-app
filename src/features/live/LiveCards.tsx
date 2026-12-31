import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatCount } from '@/lib/format';
import type { LiveNow } from '@/api/live';
import { cn } from '@/components/ui/cn';
import { HomeIcon } from '@/features/khawater/homeBits';
import { MemberFace } from '@/features/follows/MemberFace';

/** First in «حالات»: who is live now, inside a red ring that beats while the broadcast is on. */
export function LiveCard({
  stream: s,
  className,
}: {
  stream: LiveNow['streams'][number];
  className: string;
}) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/live/${s.id}`}
      aria-label={t('live.open', { name: s.host.name, n: s.viewers })}
      className={cn(
        className,
        'block bg-[radial-gradient(circle_at_50%_40%,var(--color-photo-a),var(--color-photo-b)_75%)] text-white',
      )}
    >
      {s.host.avatar ? (
        <img
          src={s.host.avatar}
          alt=""
          className="absolute inset-0 size-full scale-110 object-cover opacity-40 blur-sm"
        />
      ) : null}
      <span className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/80" />
      <span className="absolute inset-x-0 top-9 grid place-items-center">
        <span className="rounded-full bg-[#ff0033] p-[3px]">
          <span className="block rounded-full border-2 border-photo-b">
            <MemberFace card={s.host} size={60} />
          </span>
        </span>
      </span>
      <span className="absolute inset-x-2 top-2 flex items-center justify-between text-[11px] font-extrabold">
        <span className="rounded bg-[#d6002b] px-1.5 py-0.5">{t('live.badge')}</span>
        <span className="rounded bg-black/70 px-1.5 py-0.5">👁 {formatCount(s.viewers)}</span>
      </span>
      <span className="absolute inset-x-2 bottom-2 text-start">
        <span className="line-clamp-2 text-[12.5px] leading-4 font-extrabold">{s.host.name}</span>
        {s.title ? <span className="block truncate text-[11px]">{s.title}</span> : null}
      </span>
      <span
        aria-hidden
        className="absolute inset-0 rounded-2xl ring-[3px] ring-[#ff0033] ring-inset motion-safe:animate-pulse"
      />
    </Link>
  );
}

/** «ابدأ بث مباشر», for who may. */
export function GoLiveCard({ className }: { className: string }) {
  const { t } = useTranslation();
  return (
    <Link
      to="/live/new"
      className={cn(
        className,
        'flex flex-col items-center justify-center gap-3 bg-chip px-2 text-center text-[12.5px] font-extrabold text-ink hover:bg-chip-hover',
      )}
    >
      <span
        aria-hidden
        className="grid size-14 place-items-center rounded-full bg-[#d6002b] text-white"
      >
        <HomeIcon name="camera" size={28} />
      </span>
      {t('live.start')}
    </Link>
  );
}
