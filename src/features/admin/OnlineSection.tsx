import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getMemberAvatars,
  getMemberRoles,
  getOnlineMembers,
  notifyMember,
  type OnlineMember,
  type RegisteredMember,
} from '@/api/admin';
import { getAdminHelpers } from '@/api/delegates';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { MemberActions, MemberBadges } from './MemberActions';
import { useAdminMutation } from './useAdminMutation';

const MINUTES = 5;
const REFRESH_MS = 60_000;

/** Photos already fetched while the admin page is open (id → data URL, '' for none). */
const photos = new Map<string, string>();

/** Fetches the photos not seen yet, 50 per call, once per member. */
function usePhotos(members: readonly OnlineMember[]) {
  const missing = members.filter((m) => m.has_avatar && !photos.has(m.id)).map((m) => m.id);
  const key = missing.slice(0, 50);
  const q = useQuery({
    queryKey: ['admin', 'online-photos', key],
    queryFn: async () => {
      const found = await getMemberAvatars(key);
      for (const id of key) photos.set(id, found[id] ?? '');
      return found;
    },
    enabled: key.length > 0,
    staleTime: Infinity,
  });
  // Subscribing to the query re-renders the list once new photos are in.
  return q.isSuccess;
}

/** «أونلاين دلوقتي»: members using the app right now, with their photo, name and governorate. */
export function OnlineSection() {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['admin', 'online', MINUTES],
    queryFn: () => getOnlineMembers(MINUTES),
    // Only while this page is open and in front (react-query pauses in the background).
    refetchInterval: REFRESH_MS,
  });
  const members = useMemo(() => q.data?.members ?? [], [q.data]);
  usePhotos(members);

  // «Just now» → «a minute ago» without asking the server again.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 30_000);
    return () => {
      window.clearInterval(id);
    };
  }, []);

  const [governorate, setGovernorate] = useState<string | null>(null);
  const byGovernorate = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of members) {
      const g = m.governorate ?? '';
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [members]);
  const shown =
    governorate === null ? members : members.filter((m) => (m.governorate ?? '') === governorate);

  const phones = members.map((m) => m.phone);
  const rolesQ = useQuery({
    queryKey: ['admin', 'roles', phones],
    queryFn: () => getMemberRoles(phones),
    enabled: phones.length > 0,
  });
  const roles = Object.fromEntries((rolesQ.data ?? []).map((r) => [r.phone, r]));
  const helpersQ = useQuery({
    queryKey: ['admin', 'helpers', phones],
    queryFn: () => getAdminHelpers(phones),
    enabled: phones.length > 0,
  });
  const helpers = helpersQ.data ?? new Set<string>();

  const [menu, setMenu] = useState<RegisteredMember | null>(null);
  const [notifyFor, setNotifyFor] = useState<RegisteredMember | null>(null);

  const ago = (iso: string) =>
    now - Date.parse(iso) < 60_000 ? t('admin.online.now') : relativeTime(iso, now);

  return (
    <div className="ps-4 pe-4 py-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-chip bg-chip p-3">
          <p className="flex items-center gap-2 text-2xl leading-tight font-bold tabular-nums">
            <span aria-hidden className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-wa opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex size-2.5 rounded-full bg-wa" />
            </span>
            {q.data ? formatCount(members.length) : '…'}
          </p>
          <p className="mt-1 text-xs text-sub">{t('admin.online.members')}</p>
        </div>
        <div className="rounded-chip bg-chip p-3">
          <p className="text-2xl leading-tight font-bold tabular-nums">
            {q.data ? formatCount(q.data.visitors) : '…'}
          </p>
          <p className="mt-1 text-xs text-sub">{t('admin.online.visitors')}</p>
        </div>
      </div>

      {byGovernorate.length > 1 ? (
        <div
          role="group"
          aria-label={t('admin.online.filterLabel')}
          className="mt-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]"
        >
          <FilterChip
            active={governorate === null}
            onClick={() => {
              setGovernorate(null);
            }}
          >
            {t('admin.online.allGovernorates', { count: formatCount(members.length) })}
          </FilterChip>
          {byGovernorate.map(([g, n]) => (
            <FilterChip
              key={g}
              active={governorate === g}
              onClick={() => {
                setGovernorate(g);
              }}
            >
              {g || t('admin.online.noGovernorate')} ({formatCount(n)})
            </FilterChip>
          ))}
        </div>
      ) : null}

      {shown.length ? (
        <ul className="mt-2 divide-y divide-line" aria-live="polite">
          {shown.map((m) => (
            <li key={m.phone} className="flex items-center gap-3 py-3">
              <span className="relative shrink-0">
                <Avatar name={m.name} seed={m.phone} src={photos.get(m.id) || null} size={44} />
                <span
                  aria-hidden
                  className="absolute bottom-0 start-0 size-3 rounded-full border-2 border-surface bg-wa"
                />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">
                  {m.name}
                  <MemberBadges member={m} roles={roles[m.phone]} helper={helpers.has(m.phone)} />
                </p>
                <p className="truncate text-xs text-sub">
                  {m.governorate || t('admin.online.noGovernorate')}
                  {' • '}
                  {t('rewards.points', { count: m.points })}
                </p>
              </div>
              <span
                className="shrink-0 text-xs text-sub"
                title={t('admin.online.lastSeen', { time: ago(m.last_seen) })}
              >
                {ago(m.last_seen)}
              </span>
              <button
                type="button"
                aria-label={t('admin.registered.menu', { name: m.name })}
                onClick={() => {
                  setMenu(m);
                }}
                className="relative grid size-9 shrink-0 place-items-center rounded-full text-xl hover:bg-chip after:absolute after:-inset-1 after:content-['']"
              >
                <span aria-hidden>⋮</span>
              </button>
            </li>
          ))}
        </ul>
      ) : q.isFetched ? (
        <div className="py-10 text-center">
          <p className="text-base font-bold">{t('admin.online.empty')}</p>
          <p className="mt-1 text-sm text-sub">{t('admin.online.emptyHint')}</p>
        </div>
      ) : null}

      <div className="mt-4 flex items-start justify-between gap-3">
        <p className="text-xs text-sub">
          {t('admin.online.hint', { minutes: formatCount(q.data?.minutes ?? MINUTES) })}
          <br />
          {t('admin.online.levelsOff')}
        </p>
        <Button size="sm" disabled={q.isFetching} onClick={() => void q.refetch()}>
          {t('admin.online.refresh')}
        </Button>
      </div>

      <MemberActions
        member={menu}
        roles={roles}
        helpers={helpers}
        onClose={() => {
          setMenu(null);
        }}
        extra={(m) => (
          <Button
            block
            size="lg"
            onClick={() => {
              setMenu(null);
              setNotifyFor(m);
            }}
          >
            {t('admin.online.notify')}
          </Button>
        )}
      />
      <NotifySheet
        member={notifyFor}
        onClose={() => {
          setNotifyFor(null);
        }}
      />
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 shrink-0 items-center rounded-pill px-3 text-xs font-semibold whitespace-nowrap',
        active ? 'bg-primary text-on-primary' : 'bg-chip hover:bg-chip-hover',
      )}
    >
      {children}
    </button>
  );
}

/** A notice to one member: title and message, then it reaches their notifications and phone. */
function NotifySheet({
  member,
  onClose,
}: {
  member: RegisteredMember | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={member !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={member ? t('admin.online.notifyTitle', { name: member.name }) : ''}
      description={t('admin.online.notifyHint')}
    >
      {member ? <NotifyForm key={member.phone} member={member} onDone={onClose} /> : null}
    </Sheet>
  );
}

function NotifyForm({ member, onDone }: { member: RegisteredMember; onDone: () => void }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const send = useAdminMutation(
    () => notifyMember(member.phone, title.trim(), body.trim()),
    () => t('admin.online.notifyDone', { name: member.name }),
  );
  return (
    <form
      className="flex flex-col gap-3 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate(undefined, { onSuccess: onDone });
      }}
    >
      <TextField
        label={t('admin.notifications.broadcastTitle')}
        value={title}
        maxLength={80}
        required
        onChange={(e) => {
          setTitle(e.target.value);
        }}
      />
      <TextField
        label={t('admin.notifications.broadcastBody')}
        value={body}
        maxLength={300}
        onChange={(e) => {
          setBody(e.target.value);
        }}
      />
      <Button
        type="submit"
        variant="primary"
        size="lg"
        block
        disabled={!title.trim() || send.isPending}
      >
        {t('admin.online.notifySend')}
      </Button>
    </form>
  );
}
