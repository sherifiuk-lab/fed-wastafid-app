import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { askToSpeak, getSpeakList, letSpeak, type LiveState } from '@/api/live';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace } from '@/features/follows/MemberFace';
import { useSession } from '@/state/session';
import { ROUND } from './LiveBadge';
import { LiveIcon } from './LiveIcons';
import type { useMic } from './useMic';

/** «اطلب تتكلم» for a viewer; again takes the request back. */
export function AskButton({
  id,
  state,
  refresh,
}: {
  id: string;
  state: LiveState;
  refresh: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone ?? '');
  const asked = state.speak === 'asked';
  const ask = useMutation({
    mutationFn: () => askToSpeak(phone, id, !asked),
    onSuccess: () => {
      if (!asked) toast(t('live.speakSent'));
      return refresh();
    },
    onError: (e) => {
      toastError(errorText(e));
    },
  });
  if (state.speak_max < 1 || (state.speak && !asked)) return null;
  return (
    <button
      type="button"
      disabled={ask.isPending}
      aria-label={t(asked ? 'live.speakAsked' : 'live.speak')}
      onClick={() => {
        ask.mutate();
      }}
      className={cn(ROUND, asked && 'bg-[#f2b100] text-[#2a2000] hover:bg-[#f2b100]')}
    >
      <LiveIcon name="mic" />
    </button>
  );
}

const NOBODY = { id: '', name: '', avatar: '' };

/** The host said yes, or invited me: the microphone opens only when I tap. */
export function SpeakSheet({
  state,
  mic,
  host,
}: {
  host: { id: string; name: string; avatar: string } | undefined;
  state: LiveState | null;
  mic: ReturnType<typeof useMic>;
}) {
  const { t } = useTranslation();
  const speak = state?.status === 'live' ? state.speak : null;
  const account = useSession((s) => s.account);
  const open = mic.step !== 'on' && !mic.quiet && Boolean(speak) && speak !== 'asked';
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) mic.stop();
      }}
      title={t(speak === 'invited' ? 'live.speakInvited' : 'live.speakYes')}
      description={t('live.speakHint')}
    >
      <div aria-hidden className="mb-5 flex items-center justify-center gap-3.5">
        <span className="rounded-full ring-4 ring-[#f2b100]">
          <MemberFace card={host ?? NOBODY} size={84} />
        </span>
        <span className="fw-eq flex h-8 items-center gap-1 text-read">
          {[12, 24, 32, 18, 26, 14].map((h, i) => (
            <span key={i} className="w-1 rounded-pill bg-current" style={{ height: h }} />
          ))}
        </span>
        <span className="rounded-full ring-4 ring-[#00a884]">
          <MemberFace card={{ ...NOBODY, avatar: account?.avatar ?? '' }} size={84} />
        </span>
      </div>
      <div className="flex flex-wrap gap-2 pb-2 *:flex-1">
        <Button size="lg" className="flex-1" disabled={mic.step !== 'off'} onClick={mic.stop}>
          {t('live.speakLater')}
        </Button>
        <Button
          size="lg"
          variant="primary"
          className="flex-1"
          disabled={mic.step !== 'off'}
          onClick={() => void mic.start()}
        >
          <LiveIcon name="mic" />
          {t('live.speakOpen')}
        </Button>
      </div>
    </Sheet>
  );
}

/** The host answers those who asked to talk, and invites others who are watching. */
export function GuestsSheet({
  id,
  open,
  max,
  onClose,
  onDone,
}: {
  id: string;
  open: boolean;
  max: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const qc = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const key = ['live', 'guests', id];
  const people = useQuery({
    queryKey: key,
    queryFn: () => getSpeakList(phone, id),
    enabled: open,
    refetchInterval: 5000,
  });
  const answer = useMutation({
    mutationFn: (v: { member: string; yes: boolean; invite?: boolean }) =>
      letSpeak(phone, id, v.member, v.yes),
    onSuccess: (_d, v) => {
      if (v.invite) toast(t('live.guestInviteSent'));
      onDone();
    },
    onError: (e) => {
      toastError(errorText(e));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
  const list = people.data ?? [];
  const on = list.filter((p) => p.status === 'on');
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('live.guests')}
      description={t('live.guestsHint', { n: max })}
    >
      <ul aria-label={t('live.speaking')} className="mb-4 flex gap-3">
        {on.map((p) => (
          <li
            key={p.id}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-[20px] bg-read-soft p-3 text-sm font-bold"
          >
            <span className="rounded-full ring-[3px] ring-[#00a884]">
              <MemberFace card={p} size={60} />
            </span>
            <span className="max-w-full truncate">{p.name}</span>
            <span className="text-xs font-semibold text-read">{t('live.speaking')}</span>
            <button
              type="button"
              disabled={answer.isPending}
              aria-label={`${t('live.guestNo')} ${p.name}`}
              onClick={() => {
                answer.mutate({ member: p.id, yes: false });
              }}
              className="absolute end-1 top-1 grid size-10 place-items-center rounded-full hover:bg-chip"
            >
              <LiveIcon name="close" size={18} />
            </button>
          </li>
        ))}
        {Array.from({ length: Math.max(0, max - on.length) }, (_, i) => (
          <li
            key={i}
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-[20px] border-2 border-dashed border-line p-3 text-center text-sm font-bold"
          >
            <span className="grid size-15 place-items-center rounded-full bg-chip text-sub">
              <LiveIcon name="mic" size={26} />
            </span>
            {t('live.seatFree')}
            <span className="text-xs font-normal text-sub">{t('live.seatHint')}</span>
          </li>
        ))}
      </ul>
      {[
        {
          title: t('live.guestsAsking'),
          list: list.filter((p) => p.status !== 'off' && p.status !== 'on'),
        },
        { title: t('live.guestsWatching'), list: list.filter((p) => p.status === 'off') },
      ].map((g) =>
        g.list.length ? (
          <section key={g.title} aria-label={g.title}>
            <h3 className="font-bold">{g.title}</h3>
            <ul className="flex flex-col pb-2">
              {g.list.map((p) => (
                <li key={p.id} className="flex min-h-14 items-center gap-2 py-2">
                  <MemberFace card={p} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{p.name}</p>
                    {p.status !== 'off' ? (
                      <p className="text-xs text-sub">
                        {t(p.status === 'asked' ? 'live.guestsAsked' : 'live.guestWaiting')}
                      </p>
                    ) : null}
                  </div>
                  {p.status === 'off' ? (
                    <Button
                      disabled={answer.isPending}
                      aria-label={`${t('live.guestInvite')} ${p.name}`}
                      onClick={() => {
                        answer.mutate({ member: p.id, yes: true, invite: true });
                      }}
                    >
                      {t('live.guestInvite')}
                    </Button>
                  ) : (
                    <>
                      {p.status === 'asked' ? (
                        <Button
                          variant="primary"
                          disabled={answer.isPending}
                          aria-label={`${t('live.guestYes')} ${p.name}`}
                          onClick={() => {
                            answer.mutate({ member: p.id, yes: true });
                          }}
                        >
                          {t('live.guestYes')}
                        </Button>
                      ) : null}
                      <Button
                        disabled={answer.isPending}
                        aria-label={`${t('live.guestNo')} ${p.name}`}
                        onClick={() => {
                          answer.mutate({ member: p.id, yes: false });
                        }}
                      >
                        {p.status === 'asked' ? t('live.guestNo') : '×'}
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
      {people.data?.length ? null : (
        <p className="py-4 text-center text-sm text-sub">
          {people.isPending ? t('common.loading') : t('live.guestsNone')}
        </p>
      )}
    </Sheet>
  );
}
