import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  markNotificationsRead,
  type MemberNotification,
  type NotificationsPage as Page,
} from '@/api/notifications';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { useSession } from '@/state/session';
import { notificationKeys, useNotifications } from './queries';
import { promoOf } from './promo';
import { PromoCard } from './PromoCard';
import { relativeTime } from './relativeTime';

const ICONS: Record<string, string> = {
  points: '⭐',
  draw_join: '🎟️',
  draw_countdown: '⏳',
  draw_win: '🏆',
  draw_result: '🎡',
  draw_refund: '↩️',
  system: '📣',
  ad_new: '📢',
};

const routeOf = (n: MemberNotification) => {
  const route = n.data?.route;
  return typeof route === 'string' && route.startsWith('/') ? route : null;
};

/** «الإشعارات» (HANDOFF §3.6): kept on the server; opening the tab marks them read. */
export function NotificationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const openAuth = useSession((s) => s.openAuth);
  const q = useNotifications();
  const markedFor = useRef<string | null>(null);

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

  const items = q.data?.items ?? [];
  return (
    <section aria-labelledby="notifications-title" className="ps-4 pe-4 py-4">
      <h2 id="notifications-title" className="mb-2 text-lg font-bold">
        {t('notifications.title')}
      </h2>
      {q.isPending ? (
        <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : items.length ? (
        <ul className="divide-y divide-line">
          {items.map((n) => {
            const route = routeOf(n);
            const promo = promoOf(n.data);
            const content = (
              <>
                <span
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-chip text-xl"
                >
                  {ICONS[n.kind] ?? '🔔'}
                </span>
                <span className="min-w-0 flex-1 text-start">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold">{n.title}</span>
                    {!n.read ? (
                      <span className="shrink-0 rounded-chip bg-live-soft px-1.5 text-xs font-semibold text-danger">
                        {t('notifications.unread')}
                      </span>
                    ) : null}
                  </span>
                  {n.body ? <span className="block text-sm text-sub">{n.body}</span> : null}
                  <span className="block text-xs text-sub">
                    {t(`notifications.kind.${n.kind}` as 'notifications.kind.points', {
                      defaultValue: '',
                    })}
                    {' • '}
                    <time dateTime={n.created_at}>{relativeTime(n.created_at)}</time>
                  </span>
                </span>
              </>
            );
            return (
              <li key={n.id} className={cn(!n.read && 'bg-gold-soft/40')}>
                {route && !promo ? (
                  <button
                    type="button"
                    onClick={() => void navigate(route)}
                    className="flex w-full items-start gap-3 py-3 hover:bg-chip/60"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="py-3">
                    <div className="flex items-start gap-3">{content}</div>
                    {promo ? (
                      <div className="ps-[52px]">
                        <PromoCard promo={promo} />
                      </div>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-sub">{t('notifications.empty')}</p>
      )}
    </section>
  );
}
