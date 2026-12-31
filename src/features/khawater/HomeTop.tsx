import '@fontsource-variable/alexandria';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/components/ui/cn';
import { BirthdayButton } from '@/features/birthday/BirthdayButton';
import { MemberFace } from '@/features/follows/MemberFace';
import { useLiveNow } from '@/features/live/useLive';
import { useBalanceChange } from '@/features/shell/useBalanceChange';
import { firstName, formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { HomeIcon } from './homeBits';

/** First on «الرئيسية»: my photo (opens «خواطري»), my balance, «ميلادي» and my broadcasts. */
export function HomeTop() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const { points, key, text } = useBalanceChange();
  const canHost = useLiveNow().data?.can_host;
  if (!account) return null;
  return (
    <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 pt-3 pb-1.5">
      <Link
        to="/khawater?show=mine"
        aria-label={t('khawater.myPosts')}
        className="shrink-0 rounded-full bg-[conic-gradient(from_200deg,var(--color-gold),var(--color-air),var(--color-gold))] p-[2.5px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-top"
      >
        <span className="block rounded-full bg-top p-[2px]">
          <MemberFace
            card={{ id: account.phone, name: account.name, avatar: account.avatar }}
            size={46}
          />
        </span>
      </Link>
      <Link
        key={key}
        to="/points"
        aria-label={t('app.points', { count: points })}
        className={cn('relative min-w-0 flex-1 rounded-2xl', text && 'fw-glow')}
      >
        <span className="block truncate text-[13px] leading-5 text-top-sub">
          {t('home.hello', { name: firstName(account.name) })}
        </span>
        <span className="flex items-center gap-1.5 text-[25px] leading-8 font-extrabold text-top-gold tabular-nums">
          {formatCount(points)}
          <span aria-hidden className="text-base">
            ★
          </span>
          {text ? (
            <span
              aria-hidden
              dir="ltr"
              className="fw-bump rounded-pill bg-gold px-1.5 text-xs font-extrabold text-on-gold"
            >
              {text}
            </span>
          ) : null}
        </span>
      </Link>
      <BirthdayButton round />
      <Link
        to={canHost ? '/my-lives' : '/live-activity'}
        aria-label={t(canHost ? 'live.mine' : 'live.activity')}
        className="grid size-11 shrink-0 place-items-center rounded-full bg-top-soft text-on-top hover:opacity-80"
      >
        <HomeIcon name="camera" />
      </Link>
    </div>
  );
}
