import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router';
import { BellIcon } from '@/components/icons';
import { useSession } from '@/state/session';
import { useNotifications } from './queries';

/** White bell next to «ميلادي», a gold count, and a little ring when something new arrives. */
export function NotificationBell() {
  const { t } = useTranslation();
  const signedIn = useSession((s) => Boolean(s.account));
  const q = useNotifications();
  const unread = q.data?.unread ?? 0;
  const last = useRef<number | null>(null);
  const [ring, setRing] = useState(0);
  useEffect(() => {
    const prev = last.current;
    last.current = unread;
    if (prev !== null && unread > prev) setRing((n) => n + 1);
  }, [unread]);
  if (!signedIn) return null;
  return (
    <NavLink
      to="/notifications"
      aria-label={
        unread > 0 ? t('notifications.unreadTab', { count: unread }) : t('notifications.title')
      }
      className={({ isActive }) =>
        `relative grid size-9 shrink-0 place-items-center rounded-full hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white after:absolute after:-inset-1 after:content-[''] ${
          isActive ? 'bg-white text-brand' : 'bg-brand-dark text-white'
        }`
      }
    >
      <span key={ring} className={ring ? 'fw-shake' : undefined}>
        <BellIcon size={20} />
      </span>
      {unread > 0 ? (
        <span
          aria-hidden
          className="absolute -top-1.5 -end-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-brand bg-gold px-1 text-[11px] font-extrabold text-gold-ink tabular-nums"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </NavLink>
  );
}
