import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setBirthdayPrefs, type BoardScope, type MyBirthday } from '@/api/birthday';
import { PersonIcon } from '@/components/icons';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { openExternal, whatsAppChatUrl } from '@/lib/whatsapp';
import { useSession } from '@/state/session';
import { badgeStates, nextBadge } from './badges';
import { monthName } from './date';
import { CakeMark } from './CakeMark';
import { FollowButton } from '@/features/follows/FollowButton';
import { MaybeMemberLink } from '@/features/follows/MemberFace';
import { useBirthdayUi } from './ui';
import { birthdayKeys, useFriendsBirthdays, usePresenceBoard } from './queries';

/** The last seven days: a filled dot for every day that counted. */
export function WeekStrip({ week }: { week: MyBirthday['week'] }) {
  const { t } = useTranslation();
  if (week.length === 0) return null;
  const name = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString('ar-EG', { weekday: 'short' });
  return (
    <ul aria-label={t('birthday.weekTitle')} className="mt-3 flex justify-between gap-1">
      {week.map((d) => (
        <li key={d.day} className="flex flex-col items-center gap-1 text-xs text-sub">
          <span
            className={`grid size-7 place-items-center rounded-full text-xs font-bold ${
              d.counted
                ? 'bg-brand text-white'
                : d.frozen
                  ? 'bg-gold-soft text-gold-ink'
                  : 'bg-surface text-sub'
            }`}
          >
            <span aria-hidden>{d.counted ? '✓' : d.frozen ? '❄' : ''}</span>
            <span className="sr-only">
              {d.counted
                ? t('birthday.dayDone')
                : d.frozen
                  ? t('birthday.dayFrozen')
                  : t('birthday.dayMissed')}
            </span>
          </span>
          <span>{name(d.day)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Badges({ totalDays }: { totalDays: number }) {
  const { t } = useTranslation();
  const next = nextBadge(totalDays);
  return (
    <section className="rounded-chip bg-chip p-3">
      <h3 className="text-sm font-bold">{t('birthday.badgesTitle')}</h3>
      <ul className="mt-2 flex gap-2">
        {badgeStates(totalDays).map((b) => (
          <li
            key={b.key}
            className={`flex-1 rounded-chip p-2 text-center text-xs font-bold ${
              b.earned ? 'bg-gold-soft text-gold-ink' : 'bg-surface text-sub'
            }`}
          >
            <span aria-hidden className="block text-lg">
              {b.earned ? '★' : '☆'}
            </span>
            {t('birthday.badgeDays', { days: formatCount(b.days) })}
            <span className="sr-only">
              {' '}
              {b.earned ? t('birthday.badgeEarned') : t('birthday.badgeLocked')}
            </span>
          </li>
        ))}
      </ul>
      {next ? (
        <p className="mt-2 text-xs text-sub">
          {t('birthday.badgeNext', { left: formatCount(next.left), days: formatCount(next.days) })}
        </p>
      ) : null}
    </section>
  );
}

export function Board() {
  const { t } = useTranslation();
  const myGov = useSession((s) => s.account?.governorate ?? '');
  const [scope, setScope] = useState<BoardScope>(myGov ? 'governorate' : 'country');
  const q = usePresenceBoard(scope, true);
  const board = q.data;
  const setOpen = useBirthdayUi((x) => x.setOpen);
  const closeSheet = () => {
    setOpen(false);
  };
  const title =
    scope === 'country'
      ? t('birthday.boardTitleCountry')
      : t('birthday.boardTitle', { name: board?.governorate || myGov });
  const tab = (value: BoardScope, label: string) => (
    <button
      type="button"
      aria-pressed={scope === value}
      onClick={() => {
        setScope(value);
      }}
      className={`relative h-9 flex-1 rounded-pill text-sm font-semibold after:absolute after:-inset-1 after:content-[''] ${
        scope === value ? 'bg-primary text-on-primary' : 'bg-surface text-ink'
      }`}
    >
      {label}
    </button>
  );
  return (
    <section className="rounded-chip bg-chip p-3">
      <h3 className="text-sm font-bold">{title}</h3>
      <div className="mt-2 flex gap-2">
        {myGov ? tab('governorate', t('birthday.boardMine')) : null}
        {tab('country', t('birthday.boardCountry'))}
      </div>
      {!board ? (
        <p className="mt-2 text-xs text-sub">{t('common.loading')}</p>
      ) : board.top.length === 0 ? (
        <p className="mt-2 text-xs text-sub">{t('birthday.boardEmpty')}</p>
      ) : (
        <ol className="mt-2 flex flex-col gap-1">
          {board.top.map((r) => (
            <li
              key={`${String(r.rank)}-${r.name}`}
              className={`flex items-center gap-3 rounded-chip px-2 py-1.5 ${
                r.me ? 'bg-gold-soft' : ''
              }`}
            >
              <span className="w-6 shrink-0 text-center text-sm font-bold tabular-nums">
                {formatCount(r.rank)}
              </span>
              <MaybeMemberLink id={r.me ? null : r.id} onClick={closeSheet}>
                {r.avatar ? (
                  <Avatar name={r.name} seed={r.name} src={r.avatar} size={36} />
                ) : (
                  <span
                    aria-hidden
                    className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-sub"
                  >
                    <PersonIcon size={20} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">
                    {r.name}
                    {r.me ? ` (${t('birthday.you')})` : ''}
                    {r.birthday ? <CakeMark /> : null}
                  </span>
                  {r.governorate ? (
                    <span className="block truncate text-xs text-sub">{r.governorate}</span>
                  ) : null}
                </span>
              </MaybeMemberLink>
              <span className="shrink-0 text-sm tabular-nums text-sub">
                {t('birthday.boardDays', { days: formatCount(r.days) })}
              </span>
              {r.id && !r.me ? (
                <FollowButton
                  member={{ id: r.id, name: r.name, following: r.following, follows_me: false }}
                  small
                />
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {board?.me && !board.top.some((r) => r.me) ? (
        <p className="mt-2 text-xs text-sub">
          {t('birthday.boardMe', {
            rank: formatCount(board.me.rank),
            days: formatCount(board.me.days),
          })}
        </p>
      ) : null}
    </section>
  );
}

export function Friends() {
  const { t } = useTranslation();
  const q = useFriendsBirthdays(true);
  const list = q.data ?? [];
  if (list.length === 0) return null;
  return (
    <section className="rounded-chip bg-chip p-3">
      <h3 className="text-sm font-bold">{t('birthday.friendsTitle')}</h3>
      <ul className="mt-2 flex flex-col gap-2">
        {list.map((f) => (
          <li key={f.phone} className="flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{f.name}</span>
              <span className="block text-xs text-sub">
                {f.days_left === 0
                  ? t('birthday.friendToday')
                  : t('birthday.friendIn', {
                      count: formatCount(f.days_left),
                      date: `${formatCount(f.day)} ${monthName(f.month)}`,
                    })}
              </span>
            </span>
            <Button
              onClick={() => {
                openExternal(whatsAppChatUrl(f.phone, t('birthday.greeting', { name: f.name })));
              }}
            >
              {t('birthday.sendGreeting')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Two switches, saved as soon as they are touched. */
export function Prefs({ data }: { data: MyBirthday }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  // Shown at once; put back if the server says no.
  const [share, setShare] = useState(data.share_birthday);
  const [reminder, setReminder] = useState(data.reminder);
  const [badge, setBadge] = useState(data.show_badge);
  if (!phone) return null;
  const save = async (prefs: { share?: boolean; reminder?: boolean; badge?: boolean }) => {
    if (prefs.share !== undefined) setShare(prefs.share);
    if (prefs.reminder !== undefined) setReminder(prefs.reminder);
    if (prefs.badge !== undefined) setBadge(prefs.badge);
    try {
      await setBirthdayPrefs(phone, prefs);
      await queryClient.invalidateQueries({ queryKey: birthdayKeys.mine(phone) });
    } catch (e) {
      setShare(data.share_birthday);
      setReminder(data.reminder);
      setBadge(data.show_badge);
      toastError(errorText(e));
    }
  };
  return (
    <section className="flex flex-col gap-3 rounded-chip bg-chip p-3">
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={share}
          className="mt-0.5 size-5 shrink-0"
          onChange={(e) => {
            void save({ share: e.target.checked });
          }}
        />
        <span>
          {t('birthday.shareLabel')}
          <span className="block text-xs text-sub">{t('birthday.shareHint')}</span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={reminder}
          className="mt-0.5 size-5 shrink-0"
          onChange={(e) => {
            void save({ reminder: e.target.checked });
          }}
        />
        <span>
          {t('birthday.reminderLabel')}
          <span className="block text-xs text-sub">{t('birthday.reminderHint')}</span>
        </span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={badge}
          className="mt-0.5 size-5 shrink-0"
          onChange={(e) => {
            void save({ badge: e.target.checked });
          }}
        />
        <span>
          {t('birthday.badgeLabel')}
          <span className="block text-xs text-sub">{t('birthday.badgeHint')}</span>
        </span>
      </label>
    </section>
  );
}
