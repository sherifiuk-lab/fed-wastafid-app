import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setBirthdayPrefs, type MyBirthday, type PresenceBoard } from '@/api/birthday';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { openExternal, whatsAppChatUrl } from '@/lib/whatsapp';
import { useSession } from '@/state/session';
import { badgeStates, nextBadge } from './badges';
import { monthName } from './date';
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
              d.counted ? 'bg-brand text-white' : 'bg-line text-sub'
            }`}
          >
            <span aria-hidden>{d.counted ? '✓' : ''}</span>
            <span className="sr-only">
              {d.counted ? t('birthday.dayDone') : t('birthday.dayMissed')}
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
              b.earned ? 'bg-gold-soft text-gold-ink' : 'bg-line text-sub'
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

type BoardRow = PresenceBoard['top'][number];

const MEDALS = ['🥇', '🥈', '🥉'] as const;
const RINGS = ['#F2B100', '#AEB7C2', '#CD7F32'] as const;
const PILLARS = ['h-16', 'h-11', 'h-8'] as const;

function PodiumSpot({ row }: { row: BoardRow }) {
  const { t } = useTranslation();
  const i = Math.min(row.rank, 3) - 1;
  const first = row.rank === 1;
  return (
    <li className="flex min-w-0 flex-1 flex-col items-center justify-end text-center">
      {first ? (
        <span aria-hidden className="text-xl leading-none">
          👑
        </span>
      ) : null}
      <span className="relative mt-1">
        <Avatar
          name={row.name}
          seed={row.name}
          src={row.avatar}
          size={first ? 64 : 52}
          className="ring-[3px] ring-offset-2 ring-offset-chip"
          style={{ ['--tw-ring-color' as string]: RINGS[i] }}
        />
        <span aria-hidden className="absolute -bottom-1 -start-1 text-lg leading-none">
          {MEDALS[i]}
        </span>
      </span>
      <span
        className={`mt-2 line-clamp-2 w-full text-xs font-bold leading-tight ${row.me ? 'text-brand-dark' : ''}`}
      >
        {row.name}
        {row.me ? ` (${t('birthday.you')})` : ''}
      </span>
      {row.governorate ? (
        <span className="w-full truncate text-[11px] text-sub">📍 {row.governorate}</span>
      ) : null}
      {row.streak > 1 ? (
        <span className="text-[11px] font-semibold text-gold-ink">
          {t('birthday.boardStreak', { days: formatCount(row.streak) })}
        </span>
      ) : null}
      <span
        className={`mt-1 flex w-full flex-col items-center justify-center rounded-t-chip ${PILLARS[i] ?? ''} ${
          first ? 'bg-gold text-on-gold' : 'bg-line text-ink'
        }`}
      >
        <span className="text-sm font-extrabold tabular-nums">
          {t('birthday.boardDays', { days: formatCount(row.days) })}
        </span>
        <span className="sr-only">{t('birthday.boardRank', { rank: formatCount(row.rank) })}</span>
      </span>
    </li>
  );
}

function BoardLine({ row }: { row: BoardRow }) {
  const { t } = useTranslation();
  return (
    <li
      className={`flex items-center gap-2 rounded-chip px-2 py-1.5 ${row.me ? 'bg-gold-soft' : 'bg-surface'}`}
    >
      <span className="w-6 shrink-0 text-center text-xs font-bold tabular-nums text-sub">
        {formatCount(row.rank)}
      </span>
      <Avatar name={row.name} seed={row.name} src={row.avatar} size={36} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm ${row.me ? 'font-bold' : 'font-semibold'}`}>
          {row.name}
          {row.me ? ` (${t('birthday.you')})` : ''}
        </span>
        <span className="block truncate text-[11px] text-sub">
          {row.governorate ? `📍 ${row.governorate}` : ''}
          {row.governorate && row.streak > 1 ? ' · ' : ''}
          {row.streak > 1 ? t('birthday.boardStreak', { days: formatCount(row.streak) }) : ''}
        </span>
      </span>
      <span className="shrink-0 rounded-full bg-chip px-2 py-0.5 text-xs font-bold tabular-nums">
        {t('birthday.boardDays', { days: formatCount(row.days) })}
      </span>
    </li>
  );
}

/** The motivating line under the board: who to pass next, or how far the top 10 is. */
function chaseText(board: PresenceBoard, t: TFunction): string | null {
  const me = board.me;
  if (!me) return t('birthday.boardJoin');
  if (me.rank === 1) return null;
  const above = board.top.find((r) => r.rank === me.rank - 1);
  if (above) {
    return t('birthday.boardChase', {
      days: formatCount(Math.max(1, above.days - me.days + 1)),
      name: above.name.split(' ')[0] ?? above.name,
    });
  }
  const last = board.top[board.top.length - 1];
  if (last)
    return t('birthday.boardTop10', { days: formatCount(Math.max(1, last.days - me.days + 1)) });
  return null;
}

export function Board() {
  const { t } = useTranslation();
  const q = usePresenceBoard(true);
  const board = q.data;
  if (!board || !board.governorate || board.top.length === 0) return null;
  const podium = board.top.filter((r) => r.rank <= 3);
  // Second, first, third: the winner stands in the middle.
  const order = [podium[1], podium[0], podium[2]].filter((r): r is BoardRow => Boolean(r));
  const rest = board.top.filter((r) => r.rank > 3);
  const meOutside = board.me && !board.top.some((r) => r.me) ? board.me : null;
  const chase = chaseText(board, t);
  return (
    <section className="overflow-hidden rounded-chip bg-chip">
      <header className="bg-gradient-to-l from-brand-dark to-brand px-3 py-3 text-white">
        <h3 className="text-sm font-bold">
          <span aria-hidden>🏆 </span>
          {t('birthday.boardTitle', { name: board.governorate })}
        </h3>
        <p className="mt-0.5 text-[11px] opacity-90">{t('birthday.boardSubtitle')}</p>
      </header>
      <ol className="flex items-end gap-2 px-3 pt-4">
        {order.map((r) => (
          <PodiumSpot key={`p-${String(r.rank)}`} row={r} />
        ))}
      </ol>
      {rest.length > 0 ? (
        <ol start={4} className="flex flex-col gap-1.5 p-3">
          {rest.map((r) => (
            <BoardLine key={`l-${String(r.rank)}`} row={r} />
          ))}
        </ol>
      ) : (
        <div className="h-3" />
      )}
      {meOutside || chase ? (
        <div className="mx-3 mb-3 rounded-chip border border-dashed border-gold bg-gold-soft px-3 py-2 text-xs">
          {meOutside ? (
            <p className="font-bold text-gold-ink">
              {t('birthday.boardMe', {
                rank: formatCount(meOutside.rank),
                days: formatCount(meOutside.days),
              })}
            </p>
          ) : null}
          {chase ? <p className="text-gold-ink">{chase}</p> : null}
        </div>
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
  if (!phone) return null;
  const save = async (prefs: { share?: boolean; reminder?: boolean }) => {
    if (prefs.share !== undefined) setShare(prefs.share);
    if (prefs.reminder !== undefined) setReminder(prefs.reminder);
    try {
      await setBirthdayPrefs(phone, prefs);
      await queryClient.invalidateQueries({ queryKey: birthdayKeys.mine(phone) });
    } catch (e) {
      setShare(data.share_birthday);
      setReminder(data.reminder);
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
    </section>
  );
}
