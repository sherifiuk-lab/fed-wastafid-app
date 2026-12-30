import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  markNotificationsRead,
  type MemberNotification,
  type NotificationsPage,
} from '@/api/notifications';
import { Button } from '@/components/ui/Button';
import { ShareProfileSheet } from '@/features/follows/ShareProfileSheet';
import { useInstall } from '@/features/install/installState';
import { updateApp } from '@/features/install/updateApp';
import { useSendState } from '@/features/home/sendState';
import { openExternal } from '@/lib/whatsapp';
import { useSession } from '@/state/session';
import { homeButton } from './homeButtons';
import { notificationKeys, useNotifications } from './queries';

/** A Home card older than this is not shown any more, even if never closed. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

interface CardButton {
  action: string;
  label?: string;
  url?: string;
  id?: string;
}

function cardButton(n: MemberNotification): CardButton | null {
  const b = n.data?.button;
  if (!b || typeof b !== 'object') return null;
  const { action, label, url, id } = b as Record<string, unknown>;
  if (typeof action !== 'string' || !homeButton(action)) return null;
  return {
    action,
    ...(typeof label === 'string' && label ? { label } : {}),
    ...(typeof url === 'string' && /^https:\/\/\S+$/i.test(url) ? { url } : {}),
    ...(typeof id === 'string' ? { id } : {}),
  };
}

/** The newest admin notice sent «also on Home» that this member hasn't closed yet. */
function useHomeNotice(): MemberNotification | null {
  const q = useNotifications();
  // Age is measured from when the list was fetched (kept fresh every minute).
  const now = q.dataUpdatedAt;
  return (
    q.data?.items.find(
      (n) =>
        !n.read && n.data?.home === true && now - new Date(n.created_at).getTime() < MAX_AGE_MS,
    ) ?? null
  );
}

/**
 * An admin notice shown once at the top of Home. Closing it or tapping its button marks it read,
 * so it never comes back, on any device. No request of its own: it reads the notifications list
 * the app already keeps fresh.
 */
export function HomeNoticeCard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const notice = useHomeNotice();
  const [sharing, setSharing] = useState(false);
  const [hidden, setHidden] = useState<string | null>(null);
  // Website (not added to the home screen): can still install → «حمّل»; otherwise «حدّث».
  const canInstall = useInstall((s) => s.available);

  const done = (id: string) => {
    setHidden(id);
    if (!phone) return;
    queryClient.setQueryData<NotificationsPage>(notificationKeys.list(phone), (old) =>
      old
        ? {
            unread: Math.max(0, old.unread - 1),
            items: old.items.map((n) => (n.id === id ? { ...n, read: true } : n)),
          }
        : old,
    );
    void markNotificationsRead(phone, [id]).catch(() => undefined);
  };

  const share = <ShareProfileSheet open={sharing} onClose={() => setSharing(false)} />;
  if (!phone || !notice || notice.id === hidden) return sharing ? share : null;

  const button = cardButton(notice);
  const def = button ? homeButton(button.action) : undefined;
  const run = () => {
    if (!button || !def) return;
    done(notice.id);
    if ('to' in def) void navigate(def.to);
    else if (button.action === 'contacts') {
      useSendState.getState().requestFocusTree();
      void navigate('/ads');
    } else if (button.action === 'share') setSharing(true);
    else if (button.action === 'advertiser' && button.id) void navigate(`/advertiser/${button.id}`);
    else if (button.action === 'link' && button.url) openExternal(button.url);
    else if (button.action === 'app') {
      if (canInstall) void useInstall.getState().install();
      else void updateApp();
    }
  };
  // «app» has two wordings, so the admin's own label is not used for it.
  const label =
    button?.action === 'app'
      ? t(canInstall ? 'home.notice.appDownload' : 'home.notice.appUpdate')
      : (button?.label ?? (def ? `${def.icon} ${t(`home.notice.buttons.${def.key}`)}` : ''));

  return (
    <section
      aria-label={t('home.notice.label')}
      className="relative flex flex-col gap-2 ps-4 pe-12 py-3"
    >
      <h2 className="text-sm font-bold">{notice.title}</h2>
      {notice.body ? <p className="text-xs whitespace-pre-line text-sub">{notice.body}</p> : null}
      {button && def ? (
        <Button variant="primary" className="self-start" onClick={run}>
          {label}
        </Button>
      ) : null}
      <button
        type="button"
        aria-label={t('common.close')}
        className="absolute top-2 end-2 flex size-tap items-center justify-center text-lg text-sub"
        onClick={() => done(notice.id)}
      >
        ✕
      </button>
      {share}
    </section>
  );
}
