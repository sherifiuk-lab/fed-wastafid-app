import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getDrawParticipants } from '@/api/draws';
import { PersonIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { formatDateTime } from './format';

/** «المشتركين»: the whole list of a draw, for any registered member (joined or not). */
export function ParticipantsList({ roundId, joined }: { roundId: string; joined: number }) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone);
  const [open, setOpen] = useState(false);
  const q = useInfiniteQuery({
    queryKey: ['draw-participants', roundId, phone ?? ''],
    queryFn: ({ pageParam }) => getDrawParticipants(phone ?? '', roundId, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
    enabled: open && Boolean(phone),
  });
  if (!phone)
    return <p className="text-center text-xs text-sub">{t('rewards.participants.signIn')}</p>;
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section className="w-full border-y border-line">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-tap w-full items-center justify-between ps-4 pe-4 text-start font-semibold"
      >
        <span>{t('rewards.participants.title', { count: formatCount(joined) })}</span>
        <span aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        <div className="ps-4 pe-4 pb-3">
          {q.isPending ? (
            <p className="py-4 text-center text-sm text-sub">{t('common.loading')}</p>
          ) : rows.length ? (
            <>
              <ul className="divide-y divide-line">
                {rows.map((p, i) => (
                  <li
                    key={`${p.joined_at}-${String(i)}`}
                    dir="ltr"
                    className="flex items-center gap-3 py-2.5 text-left"
                  >
                    {p.avatar ? (
                      <img
                        src={p.avatar}
                        alt=""
                        width={40}
                        height={40}
                        className="size-10 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden
                        data-testid="no-photo"
                        className="grid size-10 shrink-0 place-items-center rounded-full bg-chip text-sub"
                      >
                        <PersonIcon size={24} />
                      </span>
                    )}
                    <div dir="auto" className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">
                        {p.name}
                        {p.me ? (
                          <span className="ms-1.5 rounded-chip bg-gold-soft px-1.5 text-xs text-gold-ink">
                            {t('rewards.participants.me')}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-sub tabular-nums">{formatDateTime(p.joined_at)}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {q.hasNextPage ? (
                <Button
                  block
                  className="mt-2"
                  disabled={q.isFetchingNextPage}
                  onClick={() => void q.fetchNextPage()}
                >
                  {t('rewards.participants.more')}
                </Button>
              ) : null}
            </>
          ) : (
            <p className="py-4 text-center text-sm text-sub">{t('rewards.participants.empty')}</p>
          )}
        </div>
      ) : null}
    </section>
  );
}
