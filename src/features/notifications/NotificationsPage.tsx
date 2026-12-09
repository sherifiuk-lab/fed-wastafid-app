import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  markNotificationsRead,
  type MemberNotification,
  type NotificationsPage as Page,
} from '@/api/notifications';
import { GearIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { FollowButton } from '@/features/follows/FollowButton';
import { MemberFace } from '@/features/follows/MemberFace';
import { useSession } from '@/state/session';
import { CATEGORY_LOOK, dayGroup, iconOf, type DayGroup } from './categories';
import { NotificationSettings } from './NotificationSettings';
import { notificationKeys, useNotifications } from './queries';
import { promoOf } from './promo';
import { PromoCard } from './PromoCard';
import { relativeTime } from './relativeTime';

type Filter = 'all' | 'unread' | 'follows' | 'posts' | 'draws' | 'points' | 'offers' | 'birthday';
const FILTERS: Filter[] = [
  'all',
  'unread',
  'follows',
  'posts',
  'draws',
  'points',
  'offers',
  'birthday',
];
const GROUPS: DayGroup[] = ['today', 'yesterday', 'week', 'older'];

const routeOf = (n: MemberNotification) => {
  if (n.actor) return `/u/${n.actor.id}`;
  const route = n.data?.route;
  return typeof route === 'string' && route.startsWith('/') ? route : null;
};

function Face({ n }: { n: MemberNotification }) {
  const look = CATEGORY_LOOK[n.category] ?? CATEGORY_LOOK.system;
  return (
    <span className="relative shrink-0">
      {n.actor ? (
        <MemberFace card={n.actor} size={44} />
      ) : (
        <span
          aria-hidden
          className="grid size-11 place-items-center rounded-full text-xl"
          style={{ background: look?.bg }}
        >
          {iconOf(n.kind, n.category)}
        </span>
      )}
      {n.actor ? (
        <span
          aria-hidden
          className="absolute -bottom-1 -start-1 grid size-5 place-items-center rounded-full border-2 border-surface text-[10px]"
          style={{ background: look?.bg }}
        >
          {look?.icon}
        </span>
      ) : null}
    </span>
  );
}

/** «الإشعارات» under the bell: grouped by day, filters, the follower's photo, and settings. */
export function NotificationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const openAuth = useSession((s) => s.openAuth);
  const q = useNotifications();
  const markedFor = useRef<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [settings, setSettings] = useState(false);

  // Mark everything read once per visit, but keep showing what was new in this view.
  const unreadNow = q.data?.unread ?? 0;
  useEffect(() => {
    if (!phone || !unreadNow || markedFor.current === phone) return;
    markedFor.current = phone;
    void markNotificationsRead(phone)
      .then(() => {
        queryClient.setQueryData<Page>(notificationKeys.list(phone), (old) =>
          old ? { ...old, unread: 0 } : old,
        );
      })
      .catch(() => undefined);
  }, [phone, unreadNow, queryClient]);

  if (!phone) {
    return (
      <section className="flex flex-col items-center gap-3 ps-4 pe-4 py-10 text-center">
        <h2 className="text-xl font-bold">{t('notifications.signedOut')}</h2>
        <Button variant="primary" onClick={() => openAuth()}>
          {t('app.signIn')}
        </Button>
      </section>
    );
  }

  const all = q.data?.items ?? [];
  const count = (f: Filter) =>
    f === 'all'
      ? all.length
      : all.filter((n) => (f === 'unread' ? !n.read : n.category === f)).length;
  const shown = all.filter((n) =>
    filter === 'all' ? true : filter === 'unread' ? !n.read : n.category === filter,
  );
  const now = new Date();
  const grouped = GROUPS.map((g) => ({
    g,
    items: shown.filter((n) => dayGroup(n.created_at, now) === g),
  })).filter((x) => x.items.length > 0);

  return (
    <section aria-labelledby="notifications-title" className="py-4">
      <div className="flex items-center justify-between gap-2 ps-4 pe-4">
        <h2 id="notifications-title" className="text-xl font-extrabold">
          {t('notifications.title')}
        </h2>
        <button
          type="button"
          onClick={() => {
            setSettings(true);
          }}
          aria-label={t('notifications.settings.title')}
          className="relative grid size-10 place-items-center rounded-full bg-chip text-ink hover:bg-chip-hover after:absolute after:-inset-1 after:content-['']"
        >
          <GearIcon size={20} />
        </button>
      </div>

      {all.length > 0 ? (
        <div
          role="toolbar"
          aria-label={t('notifications.filtersLabel')}
          className="mt-3 flex gap-2 overflow-x-auto ps-4 pe-4 pb-1 [scrollbar-width:none]"
        >
          {FILTERS.filter((f) => f === 'all' || count(f) > 0).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
              }}
              className={cn(
                'h-9 shrink-0 rounded-pill px-3.5 text-sm font-bold whitespace-nowrap',
                filter === f ? 'bg-ink text-surface' : 'bg-chip text-ink hover:bg-chip-hover',
              )}
            >
              {t(`notifications.filters.${f}`)}
              {f === 'unread' ? ` ${String(count(f))}` : ''}
            </button>
          ))}
        </div>
      ) : null}

      {q.isPending ? (
        <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : all.length === 0 ? (
        <p className="ps-4 pe-4 py-8 text-center text-sm text-sub">{t('notifications.empty')}</p>
      ) : grouped.length === 0 ? (
        <p className="ps-4 pe-4 py-8 text-center text-sm text-sub">
          {t('notifications.emptyFilter')}
        </p>
      ) : (
        grouped.map(({ g, items }) => (
          <div key={g}>
            <h3 className="ps-4 pe-4 pt-4 pb-1 text-sm font-bold text-sub">
              {t(`notifications.groups.${g}`)}
            </h3>
            <ul>
              {items.map((n) => {
                const route = routeOf(n);
                const promo = promoOf(n.data);
                const text = (
                  <span className="min-w-0 flex-1 text-start">
                    <span className="block text-sm font-bold">{n.title}</span>
                    {n.body ? <span className="block text-sm text-sub">{n.body}</span> : null}
                    <span className="mt-0.5 flex items-center gap-1.5 text-xs text-sub">
                      {!n.read ? (
                        <span className="rounded-chip bg-brand px-1.5 font-bold text-white">
                          {t('notifications.unread')}
                        </span>
                      ) : null}
                      <time dateTime={n.created_at}>{relativeTime(n.created_at)}</time>
                    </span>
                  </span>
                );
                return (
                  <li
                    key={n.id}
                    className={cn(
                      'flex items-start gap-3 ps-4 pe-4 py-3',
                      !n.read && 'bg-[#eaf7f2]',
                    )}
                  >
                    {route && !promo ? (
                      <button
                        type="button"
                        onClick={() => void navigate(route)}
                        className="flex min-w-0 flex-1 items-start gap-3"
                      >
                        <Face n={n} />
                        {text}
                      </button>
                    ) : (
                      <div className="flex min-w-0 flex-1 flex-col">
                        <div className="flex items-start gap-3">
                          <Face n={n} />
                          {text}
                        </div>
                        {promo ? (
                          <div className="ps-14">
                            <PromoCard promo={promo} />
                          </div>
                        ) : null}
                      </div>
                    )}
                    {n.actor && !n.actor.following ? (
                      <span className="self-center">
                        <FollowButton member={n.actor} small />
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
      <NotificationSettings open={settings} onOpenChange={setSettings} />
    </section>
  );
}
