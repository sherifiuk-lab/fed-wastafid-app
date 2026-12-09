import { useTranslation } from 'react-i18next';
import type { PublicCard } from '@/api/follows';
import { formatCount } from '@/lib/format';
import { MemberBadge } from './MemberBadge';
import { MemberFace } from './MemberFace';

/** The white profile header (photo with the gold ring, name, badge and the three numbers). */
export function ProfileCard({ card, children }: { card: PublicCard; children?: React.ReactNode }) {
  const { t } = useTranslation();
  const stats = [
    { key: 'followers', value: card.followers_count },
    { key: 'posts', value: card.posts_count },
    { key: 'tree', value: card.tree_count ?? 0 },
  ] as const;
  return (
    <div className="flex flex-col items-center bg-surface px-4 pt-4 pb-5 text-center">
      <span className="rounded-full bg-gold p-1">
        <span className="block rounded-full bg-surface p-0.5">
          <MemberFace card={card} size={96} />
        </span>
      </span>
      <h2 className="mt-3 text-2xl font-extrabold text-ink">{card.name}</h2>
      {card.governorate ? <p className="mt-0.5 text-sm text-sub">{card.governorate}</p> : null}
      {card.badge ? <MemberBadge badge={card.badge} full className="mt-2" /> : null}
      <dl className="mt-4 flex w-full rounded-sheet border border-line [&>*+*]:border-s [&>*+*]:border-line">
        {stats.map((s) => (
          <div key={s.key} className="flex flex-1 flex-col-reverse gap-0.5 py-3">
            <dt className="text-xs text-sub">{t(`member.stats.${s.key}`)}</dt>
            <dd className="text-2xl font-extrabold tabular-nums text-brand">
              {formatCount(s.value)}
            </dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}
