import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { hearTicket, type LiveSpeaker } from '@/api/live';
import { cn } from '@/components/ui/cn';
import { MemberFace } from '@/features/follows/MemberFace';
import { useSession } from '@/state/session';
import { LiveIcon } from './LiveIcons';
import { onLost, watch } from './rtc';

/** Quieter than this is the room, not a voice. */
const TALKING = 0.02;

/** Tells the recording of the broadcast whose voice came, and when it goes. */
type OnVoice = (member: string, sound: MediaStream | null) => void;

/** Somebody's voice, on a connection of its own: one coming or going never cuts the others. */
function useVoice(
  stream: string,
  s: LiveSpeaker,
  silent: boolean,
  onSilent: () => void,
  onVoice: OnVoice | undefined,
) {
  const phone = useSession((x) => x.account?.phone ?? '');
  const audio = useRef<HTMLAudioElement>(null);
  const [talking, setTalking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const blocked = useRef(onSilent);
  const tell = useRef(onVoice);
  useEffect(() => {
    blocked.current = onSilent;
    tell.current = onVoice;
  });
  const { id: member, rev, mine } = s;
  useEffect(() => {
    if (mine) return;
    const el = audio.current;
    let on = true;
    let pc: RTCPeerConnection | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const again = () => {
      if (on) setAttempt((n) => n + 1);
    };
    const open = async () => {
      try {
        const ticket = await hearTicket(phone, stream, member);
        const next = await watch(
          ticket,
          (m) => {
            if (!on || !el) return;
            el.srcObject = m;
            tell.current?.(member, m);
            el.play().catch(() => {
              blocked.current();
            });
          },
          'hear',
        );
        // The strip may have gone while it was connecting.
        if (!on) {
          next.close();
          return;
        }
        pc = next;
        onLost(next, again);
      } catch {
        // Removed by the state when they are done; until then keep trying.
        timer = setTimeout(again, 3000);
      }
    };
    void open();
    const ear = setInterval(() => {
      const level = pc?.getReceivers()[0]?.getSynchronizationSources()[0]?.audioLevel ?? 0;
      setTalking(level > TALKING);
    }, 400);
    return () => {
      on = false;
      clearTimeout(timer);
      clearInterval(ear);
      pc?.close();
      tell.current?.(member, null);
      if (el) el.srcObject = null;
    };
  }, [attempt, stream, member, rev, mine, phone]);
  // The member turned the sound on by hand.
  useEffect(() => {
    if (!silent && audio.current?.srcObject) audio.current.play().catch(() => undefined);
  }, [silent]);
  return { audio, talking };
}

function Strip({
  stream,
  speaker,
  silent,
  onSilent,
  onVoice,
  muted,
  children,
}: {
  stream: string;
  speaker: LiveSpeaker;
  silent: boolean;
  onSilent: () => void;
  onVoice: OnVoice | undefined;
  muted: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { audio, talking } = useVoice(stream, speaker, silent, onSilent, onVoice);
  return (
    <li
      className={cn(
        'flex max-w-full items-center gap-2 rounded-pill bg-stage/85 p-1 pe-1.5 ring-2 transition-shadow',
        talking || speaker.mine ? 'ring-air' : 'ring-white/25',
      )}
    >
      <MemberFace card={speaker} size={42} />
      <div className="min-w-0 flex-1 pe-1 leading-tight">
        <p className="truncate text-sm font-extrabold">{speaker.name}</p>
        <p className="truncate text-xs text-mint">
          {speaker.mine ? t(muted ? 'live.speakingMuted' : 'live.speakingMe') : t('live.speaking')}
        </p>
      </div>
      {speaker.mine ? null : (
        <span
          aria-hidden
          className={cn(
            'flex h-6 items-center gap-[3px]',
            talking ? 'fw-eq text-air' : 'text-white/50',
          )}
        >
          {[8, 18, 12, 22].map((h, i) => (
            <span
              key={i}
              className="w-[3px] rounded-pill bg-current"
              style={{ height: talking ? h : 5 }}
            />
          ))}
        </span>
      )}
      {children}
      {speaker.mine ? null : <audio ref={audio} autoPlay />}
    </li>
  );
}

const SMALL =
  'grid h-10 min-w-10 shrink-0 place-items-center rounded-pill bg-white/20 px-2 text-sm font-bold hover:bg-white/30';

/** The viewers who talk with the host: face, name, and a green ring while they are heard. */
export function VoiceStrips({
  stream,
  speakers,
  silent,
  onSilent,
  mic,
  onRemove,
  onVoice,
  className,
}: {
  className: string;
  stream: string;
  speakers: LiveSpeaker[] | undefined;
  silent: boolean;
  onSilent: () => void;
  /** My own microphone, when I am one of them. */
  mic: { muted: boolean; toggle: () => void; stop: () => void } | undefined;
  /** The host and the admin may take one off. */
  onRemove: ((s: LiveSpeaker) => void) | undefined;
  onVoice?: OnVoice;
}) {
  const { t } = useTranslation();
  if (!speakers?.length) return null;
  return (
    <ul
      aria-label={t('live.speaking')}
      className={cn('relative mx-4 flex shrink-0 flex-col items-start gap-2', className)}
    >
      {speakers.map((s) => (
        <Strip
          key={s.id}
          stream={stream}
          speaker={s}
          silent={silent}
          onSilent={onSilent}
          onVoice={onVoice}
          muted={s.mine && mic?.muted === true}
        >
          {s.mine && mic ? (
            <>
              <button
                type="button"
                aria-label={t(mic.muted ? 'live.micOn' : 'live.micOff')}
                onClick={mic.toggle}
                className={SMALL}
              >
                <LiveIcon name={mic.muted ? 'micOff' : 'mic'} size={20} />
              </button>
              <button
                type="button"
                onClick={mic.stop}
                className="h-10 shrink-0 rounded-pill bg-[#d6002b] px-3 text-sm font-bold"
              >
                {t('live.speakStop')}
              </button>
            </>
          ) : onRemove ? (
            <button
              type="button"
              aria-label={t('live.speakRemove', { name: s.name })}
              onClick={() => {
                onRemove(s);
              }}
              className={SMALL}
            >
              <LiveIcon name="close" size={18} />
            </button>
          ) : null}
        </Strip>
      ))}
    </ul>
  );
}
