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
      className={cn(
        'grid h-11 min-w-0 flex-1 place-items-center rounded-pill bg-black/50 text-xl',
        asked && 'ring-2 ring-[#ffd54a]',
      )}
    >
      <span aria-hidden>{asked ? '🙋' : '🎙️'}</span>
    </button>
  );
}

/** The host said yes, or invited me: the microphone opens only when I tap. */
export function SpeakSheet({
  state,
  mic,
}: {
  state: LiveState | null;
  mic: ReturnType<typeof useMic>;
}) {
  const { t } = useTranslation();
  const speak = state?.status === 'live' ? state.speak : null;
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
      <div className="flex gap-2 pb-2">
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
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('live.guests')}
      description={t('live.guestsHint', { n: max })}
    >
      <ul className="flex flex-col divide-y divide-line pb-2">
        {(people.data ?? []).map((p) => (
          <li key={p.id} className="flex min-h-14 items-center gap-2 py-2">
            <MemberFace card={p} size={40} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{p.name}</p>
              {p.status !== 'off' ? (
                <p className="text-xs text-sub">
                  {t(
                    p.status === 'asked'
                      ? 'live.guestsAsked'
                      : p.status === 'on'
                        ? 'live.speaking'
                        : 'live.guestWaiting',
                  )}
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
                🎙️ {t('live.guestInvite')}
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
      {people.data?.length ? null : (
        <p className="py-4 text-center text-sm text-sub">
          {people.isPending ? t('common.loading') : t('live.guestsNone')}
        </p>
      )}
    </Sheet>
  );
}
