import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyAdvertiserRequest, type MemberRoles } from '@/api/advertisers';
import { Button } from '@/components/ui/Button';
import { useSession } from '@/state/session';
import { requestKey } from './requestKey';
import { useRoles } from './roles';
import { useAdvertiserSheets, type CreateKind } from './sheetsStore';

const KINDS: { kind: CreateKind; emoji: string; tint: string }[] = [
  { kind: 'ad', emoji: '📣', tint: 'bg-read-soft' },
  { kind: 'coupon', emoji: '🎟️', tint: 'bg-gold-soft' },
  { kind: 'reward', emoji: '🎁', tint: 'bg-love-soft' },
];

/** The parts of each explanation, in order. */
const GUIDE = {
  ad: ['ad.idea', 'ad.free', 'ad.how', 'ad.gain'],
  coupon: ['coupon.idea', 'coupon.use', 'coupon.orders', 'coupon.control', 'coupon.win'],
  reward: ['reward.idea', 'reward.how', 'reward.benefit', 'reward.gain'],
} as const satisfies Record<CreateKind, readonly string[]>;

function allowed(roles: MemberRoles, kind: CreateKind): boolean {
  if (kind === 'ad') return roles.advertiser;
  return kind === 'coupon' ? roles.coupons : roles.rewards;
}

/** «أنشئ إعلان / كوبون / جايزة» side by side, for every member. */
export function CreateButtons() {
  const { t } = useTranslation();
  const roles = useRoles();
  const open = useAdvertiserSheets((s) => s.open);
  const openAbout = useAdvertiserSheets((s) => s.openAbout);
  return (
    <div
      role="group"
      aria-label={t('advertiser.create.label')}
      className="mt-2 grid w-full max-w-sm grid-cols-3 gap-2"
    >
      {KINDS.map(({ kind, emoji, tint }) => (
        <button
          key={kind}
          type="button"
          onClick={() => (allowed(roles, kind) ? open(kind) : openAbout(kind))}
          className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[13px] font-bold text-ink hover:opacity-90 ${tint}`}
        >
          <span className="text-xl leading-none" aria-hidden>
            {emoji}
          </span>
          {t(`advertiser.create.${kind}`)}
        </button>
      ))}
    </div>
  );
}

/**
 * «اعرف المزيد»: the idea, how it works and what everybody gains. At the end of a long form it
 * opens below the screen, so the sheet scrolls to it.
 */
export function LearnMore({ kind }: { kind: CreateKind }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    top.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }, [shown]);
  return (
    <div ref={top} className="flex flex-col gap-3">
      <Button block aria-expanded={shown} onClick={() => setShown((x) => !x)}>
        {t(shown ? 'advertiser.create.less' : 'advertiser.create.more')}
      </Button>
      {shown ? (
        <dl className="flex flex-col gap-3 rounded-chip bg-chip p-4">
          {GUIDE[kind].map((part) => (
            <div key={part}>
              <dt className="font-bold">{t(`advertiser.create.guide.${part}.title`)}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-sub">
                {t(`advertiser.create.guide.${part}.body`)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/** What a member sees before they may create it: the pitch, the advertiser request, «اعرف المزيد». */
export function AboutCreating({ kind }: { kind: CreateKind }) {
  const { t } = useTranslation();
  const roles = useRoles();
  const open = useAdvertiserSheets((s) => s.open);
  const phone = useSession((s) => s.account?.phone ?? '');
  const request = useQuery({
    queryKey: requestKey(phone),
    queryFn: () => getMyAdvertiserRequest(phone),
    enabled: Boolean(phone) && !roles.advertiser,
  });
  const waiting = request.data?.status === 'pending';
  return (
    <div className="flex flex-col gap-3 pb-2">
      <p className="text-base">{t(`advertiser.create.pitch.${kind}`)}</p>
      {allowed(roles, kind) ? (
        <Button variant="primary" size="lg" block onClick={() => open(kind)}>
          {t('advertiser.create.start')}
        </Button>
      ) : roles.advertiser ? (
        <p className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink">
          {t('advertiser.create.closed')}
        </p>
      ) : waiting ? (
        <p
          role="status"
          className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink"
        >
          {t('advertiser.create.pending')}
        </p>
      ) : (
        <>
          <p className="text-sm text-sub">{t('advertiser.create.needRequest')}</p>
          <Button variant="primary" size="lg" block onClick={() => open('request')}>
            {t('advertiser.create.request')}
          </Button>
        </>
      )}
      <LearnMore key={kind} kind={kind} />
    </div>
  );
}
