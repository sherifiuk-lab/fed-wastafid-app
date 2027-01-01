import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import type { DrawItem } from '@/api/draws';
import {
  endLive,
  getMyLiveRewards,
  hostTicket,
  letSpeak,
  lookAtLive,
  pinLiveReward,
  startLive,
  type LiveState,
} from '@/api/live';
import { Button } from '@/components/ui/Button';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { cn } from '@/components/ui/cn';
import { toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { Fans } from './Fans';
import { Ring, ROUND } from './LiveBadge';
import { LiveChat } from './LiveChat';
import { GiftFans } from './GiftFans';
import { GoalBar, PollCard, PollEditor } from './LiveExtras';
import { LiveIcon, type LiveIconName } from './LiveIcons';
import { Scrim, TopBar, WheelFace } from './LiveScreen';
import { clipType, createRecorder, postClip, type Recorder } from './clips';
import { filmDraw, type Film, type Scene } from './film';
import { createMix, type Mix } from './mix';
import { GiftPicker, NoteEditor, PinnedNote } from './LivePins';
import { DrawScreen, PrizeOffer } from './LivePrize';
import { useLivePrize } from './useLivePrize';
import { ChatToggle, Floating } from './LiveReactions';
import { PlanSheet } from './PlanSheet';
import { GuestsSheet } from './Speak';
import { useChatHide } from './useChatHide';
import { useReactions } from './useReactions';
import { VoiceStrips } from './Voice';
import { fitPicture, onLost, openCamera, publish, type Facing } from './rtc';
import type { Area } from './screen/area';
import { phoneCanShare } from './screen/phoneScreen';
import {
  LEVELS,
  openScreen,
  screenSupport,
  type Levels,
  type ScreenSupport,
  type SharedScreen,
} from './screen/screen';
import { BUBBLE, type Bubble } from './screen/bubble';
import { FaceHandle, FaceLook } from './screen/FaceHandle';
import { ScreenPanel } from './screen/ScreenPanel';
import { useFaces } from './useFaces';
import { stillOf } from '@/lib/stills';
import { useShareLive } from './shareLive';
import { useAwake, useLiveNow, useLiveState, useVisibleBox } from './useLive';

const clock = (s: number) =>
  `${String(Math.floor(s / 60))}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

interface Link {
  media: { current: MediaStream | null };
  pc: { current: RTCPeerConnection | null };
  /** The broadcast that is on; null once it is over or the page is closed. */
  live: { current: string | null };
  /** Where the host sees it: how big the picture is. */
  video: { current: HTMLVideoElement | null };
}

const WHY = { app: 'live.screenApp', ios: 'live.screenIos', update: 'live.screenUpdate' } as const;
const stopTracks = (m: MediaStream | null) => {
  m?.getTracks().forEach((x) => {
    x.stop();
  });
};

/** Sends the camera up. After a cut: a new connection for the same broadcast, until one works. */
async function connect(link: Link, phone: string, stream: string, ticket: string): Promise<void> {
  if (!link.media.current) throw new Error('no camera');
  const next = await publish(link.media.current, ticket);
  if (link.live.current !== stream) {
    next.close();
    return;
  }
  link.pc.current?.close();
  link.pc.current = next;
  // Another camera or screen was chosen while it was connecting.
  for (const x of next.getSenders()) {
    const track = link.media.current.getTracks().find((m) => m.kind === x.track?.kind);
    if (track && track !== x.track) await x.replaceTrack(track);
  }
  const v = link.video.current;
  if (v) fitPicture(next, v.videoWidth, v.videoHeight);
  onLost(next, () => {
    void (async () => {
      for (let n = 0; n < 10 && link.live.current === stream; n++) {
        try {
          await connect(link, phone, stream, await hostTicket(phone, stream));
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
    })();
  });
}

/** The app's own answer when the host closes Android's question (ScreenPlugin.java). */
const isRefusal = (e: unknown) => e instanceof Error && 'code' in e && e.code === 'refused';

const LOOK_MS = 30_000;

/** «ابدأ بث مباشر»: the camera first, then the title and «ابدأ», then the broadcast itself. */
export function HostPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const box = useVisibleBox();
  const phone = useSession((s) => s.account?.phone ?? '');
  const account = useSession((s) => s.account);
  const name = account?.name ?? '';
  const me = { id: phone, name, avatar: account?.avatar ?? '' };
  const share = useShareLive();
  const now = useLiveNow();
  const allowed = now.data?.can_host === true;
  const [facing, setFacing] = useState<Facing>('user');
  const [camera, setCamera] = useState<'asking' | 'on' | 'refused'>('asking');
  // The camera, or the screen of this device. `lost`: the host or the system stopped sharing it.
  const [source, setSource] = useState<'camera' | 'screen'>('camera');
  const wanted = useRef<'camera' | 'screen'>('camera');
  const [support] = useState<ScreenSupport>(screenSupport);
  const [shared, setShared] = useState<SharedScreen | null>(null);
  const screen = useRef<SharedScreen | null>(null);
  const [lost, setLost] = useState(false);
  const [area, setArea] = useState<Area | null>(null);
  const [levels, setLevels] = useState<Levels>(LEVELS);
  const picking = useRef(false);
  // The host's face over the screen. The picture is painted from the ref, many times a second.
  const [face, setFace] = useState(false);
  const [bubble, setBubble] = useState<Bubble>(BUBBLE);
  const bubbleNow = useRef<Bubble>(BUBBLE);
  const [faceLook, setFaceLook] = useState(false);
  const [ratio, setRatio] = useState(16 / 9);
  const [why, setWhy] = useState<Exclude<ScreenSupport, 'yes'> | null>(null);
  const ready = source === 'screen' ? shared !== null : camera === 'on';
  const [title, setTitle] = useState('');
  const [stage, setStep] = useState<'ready' | 'count' | 'starting' | 'live' | 'over'>('ready');
  const [muted, setMuted] = useState(false);
  const canKeep = clipType() !== null;
  const [keep, setKeep] = useState(true);
  const [clips, setClips] = useState({ waiting: 0, saved: 0, failed: 0 });
  const recorder = useRef<Recorder | null>(null);
  const mix = useRef<Mix | null>(null);
  const scene = useRef<Scene | null>(null);
  const film = useRef<Film | null>(null);
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const media = useRef<MediaStream | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  // Set on leaving: nothing that is still on its way may turn the camera back on.
  const gone = useRef(false);
  const live = useRef<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  // Everyone who talked, for the last screen.
  const [talked, setTalked] = useState<ReadonlySet<string>>(new Set());
  const { state, comments, refresh, drop } = useLiveState(
    stage === 'live' ? id : null,
    (s: LiveState) => {
      setTalked((old) =>
        s.speakers.every((x) => old.has(x.id))
          ? old
          : new Set([...old, ...s.speakers.map((x) => x.id)]),
      );
    },
  );
  const faces = useFaces(state);
  const { floats } = useReactions(stage === 'live' ? id : null, state?.reactions);
  const [sheet, setSheet] = useState<
    'note' | 'coupon' | 'plan' | 'guests' | 'poll' | 'fans' | 'screen' | null
  >(null);
  const prize = useLivePrize(id, stage === 'live' ? state : null);
  const drawing = prize?.show ? prize : null;
  const [gifted, setGifted] = useState(false);
  const [last, setLast] = useState<DrawItem | null>(null);
  if (prize && prize.item !== last) setLast(prize.item);
  // A prize chosen before going live: its wheel is there from the first second.
  const [first, setFirst] = useState('');
  const rewards = useQuery({
    queryKey: ['live', 'rewards', phone],
    queryFn: () => getMyLiveRewards(phone),
    enabled: allowed,
  });
  const choices = (rewards.data ?? []).filter((r) => r.status !== 'drawn');
  const {
    chat,
    layer,
    hidden,
    unread,
    toggle: toggleChat,
  } = useChatHide(comments, drawing !== null);
  const [silent, setSilent] = useState(false);
  const closeSheet = () => {
    setSheet(null);
  };
  // The admin stopped it, or the time ran out.
  const ended = stage === 'live' && state?.status === 'ended';
  const step = ended ? 'over' : stage;
  useAwake(step === 'live');

  const show = useCallback((m: MediaStream) => {
    media.current = m;
    if (video.current) video.current.srcObject = m;
  }, []);

  /** Records what is on now, camera or draw, as a new piece. */
  const roll = useCallback(() => {
    const m = media.current;
    if (m) recorder.current?.start(mix.current?.record(m, film.current?.picture) ?? m);
  }, []);
  // The wheel and the winners go in a piece of their own, so the reel says who won.
  const filming = stage === 'live' && drawing !== null;
  useEffect(() => {
    if (!filming || !recorder.current) return;
    film.current = filmDraw(
      () => scene.current,
      () => video.current,
    );
    if (film.current) roll();
    return () => {
      const f = film.current;
      film.current = null;
      if (f) roll();
      f?.stop();
      scene.current = null;
    };
  }, [filming, roll]);

  // The pieces go up one after the other, on their own: leaving the page doesn't stop them.
  const record = (stream: string) => {
    if (!keep || !canKeep || !media.current) return;
    let last = Promise.resolve();
    recorder.current = createRecorder((piece) => {
      setClips((c) => ({ ...c, waiting: c.waiting + 1 }));
      last = last
        .then(() => postClip(phone, stream, piece))
        .then(
          () => {
            setClips((c) => ({ ...c, waiting: c.waiting - 1, saved: c.saved + 1 }));
            void qc.invalidateQueries({ queryKey: ['posts'] });
          },
          () => {
            setClips((c) => ({ ...c, waiting: c.waiting - 1, failed: c.failed + 1 }));
          },
        );
    });
    roll();
  };

  const shutDown = useCallback(() => {
    recorder.current?.stop();
    recorder.current = null;
    mix.current?.close();
    mix.current = null;
    pc.current?.close();
    pc.current = null;
    stopTracks(media.current);
    media.current = null;
    screen.current?.stop();
    screen.current = null;
  }, []);

  const start = useCallback(() => {
    openCamera('user').then(
      (m) => {
        // Left, or chose the screen meanwhile.
        if (gone.current || wanted.current !== 'camera') {
          stopTracks(m);
          return;
        }
        show(m);
        setCamera('on');
      },
      () => {
        setCamera('refused');
      },
    );
  }, [show]);

  useEffect(() => {
    if (!allowed) return;
    gone.current = false;
    start();
    return () => {
      gone.current = true;
      shutDown();
      if (live.current) void endLive(phone, live.current).catch(() => undefined);
      live.current = null;
    };
  }, [allowed, phone, start, shutDown]);

  const go = async () => {
    setStep('starting');
    if (keep && canKeep) mix.current ??= createMix();
    try {
      const s = await startLive(phone, title);
      // Left while it was starting.
      if (gone.current) {
        await endLive(phone, s.id);
        return;
      }
      live.current = s.id;
      await connect({ media, pc, live, video }, phone, s.id, s.ticket);
      // The page was closed meanwhile: it already ended the broadcast.
      if (live.current !== s.id) return;
      setId(s.id);
      setStep('live');
      setClips({ waiting: 0, saved: 0, failed: 0 });
      record(s.id);
      if (first)
        pinLiveReward(phone, s.id, first).catch((e: unknown) => {
          toastError(errorText(e));
        });
    } catch (e) {
      if (live.current) void endLive(phone, live.current).catch(() => undefined);
      live.current = null;
      setStep('ready');
      toastError(errorText(e));
    }
  };

  // Three, two, one. The sound of the recording has to be opened by the tap itself.
  const [count, setCount] = useState(3);
  const begin = () => {
    if (keep && canKeep) mix.current ??= createMix();
    setCount(3);
    setStep('count');
  };
  const launch = useRef(go);
  useEffect(() => {
    launch.current = go;
  });
  useEffect(() => {
    if (stage !== 'count') return;
    const timer = setTimeout(() => {
      if (count > 1) setCount(count - 1);
      else void launch.current();
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [stage, count]);

  // Every half minute a small still goes to the check.
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    if (stage !== 'live' || !id) return;
    const look = async () => {
      const image = video.current ? stillOf(video.current) : null;
      if (!image) return;
      const result = await lookAtLive(phone, id, image).catch(() => 'ok');
      if (result === 'warn') toastError(t('live.guardWarn'));
      if (result === 'stop') {
        setStopped(true);
        await refresh();
      }
    };
    const timer = setInterval(() => void look(), LOOK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [stage, id, phone, refresh, t]);

  const finish = () => {
    shutDown();
    const was = live.current;
    live.current = null;
    if (was) void endLive(phone, was).catch(() => undefined);
    setAsking(false);
    setStep('over');
  };

  useEffect(() => {
    if (!ended) return;
    live.current = null;
    shutDown();
  }, [ended, shutDown]);

  /** This picture and sound from now on, in the broadcast and in its recording. */
  const put = async (m: MediaStream) => {
    for (const s of pc.current?.getSenders() ?? []) {
      const track = m.getTracks().find((x) => x.kind === s.track?.kind);
      if (track) await s.replaceTrack(track);
    }
    show(m);
    roll();
  };

  const changeBubble = (next: Bubble) => {
    bubbleNow.current = next;
    setBubble(next);
  };

  /** False: no camera, and the screen goes on alone. */
  const putFace = async (s: SharedScreen, on: boolean): Promise<boolean> => {
    try {
      const m = await s.setFace(on ? () => bubbleNow.current : null, () => {
        if (s === screen.current) void changeFace(false);
      });
      if (s !== screen.current) return false;
      await put(m);
      return on;
    } catch {
      if (s === screen.current) toastError(t('live.faceRefused'));
      return false;
    }
  };

  const changeFace = async (on: boolean) => {
    const s = screen.current;
    if (!s || picking.current) return;
    picking.current = true;
    try {
      const shown = await putFace(s, on);
      setFace(shown);
      setFaceLook(shown);
    } finally {
      picking.current = false;
    }
  };

  const pickScreen = async () => {
    if (support !== 'yes' || picking.current) return;
    picking.current = true;
    const before = screen.current;
    // A phone shares one screen at a time.
    if (phoneCanShare()) before?.stop();
    const mine: { it: SharedScreen | null } = { it: null };
    try {
      const next = await openScreen(
        {
          title: t('live.screenNotice'),
          text: t('live.screenNoticeText'),
          stop: t('live.screenNoticeStop'),
        },
        { ...levels, micOn: source === 'camera' ? !muted : levels.micOn },
        () => {
          if (mine.it && mine.it !== screen.current) return;
          setLost(true);
          setSheet((now) => (now === 'screen' ? null : now));
        },
      );
      if (gone.current || (stage === 'live' && !live.current)) {
        next.stop();
        return;
      }
      mine.it = next;
      const old = before ? null : media.current;
      wanted.current = 'screen';
      screen.current = next;
      await put(next.media());
      stopTracks(old);
      before?.stop();
      setShared(next);
      setArea(null);
      setLevels(next.levels());
      setMuted(!next.levels().micOn);
      setSource('screen');
      setLost(false);
      // The face stays on over another screen.
      if (face) setFace(await putFace(next, true));
      if (!next.levels().micOn && !muted) toastError(t('live.screenMicRefused'));
    } catch (e) {
      // Closing the question without choosing is an answer, not an error.
      if (before && phoneCanShare()) setLost(true);
      if (!(e instanceof DOMException && e.name === 'NotAllowedError') && !isRefusal(e))
        toastError(t('live.screenFailed'));
    } finally {
      picking.current = false;
    }
  };

  const toCamera = async () => {
    if (source === 'camera' || picking.current) return;
    picking.current = true;
    setSheet(null);
    try {
      // A phone opens its camera once at a time.
      if (face && screen.current) await putFace(screen.current, false);
      setFace(false);
      const m = await openCamera('user');
      if (gone.current || (stage === 'live' && !live.current)) {
        stopTracks(m);
        return;
      }
      m.getAudioTracks().forEach((x) => {
        x.enabled = !muted;
      });
      wanted.current = 'camera';
      await put(m);
      setFacing('user');
      setCamera('on');
    } catch {
      toastError(t('live.cameraRefused'));
      // On air the screen goes on; before that the host can try the camera again.
      if (stage === 'live') return;
      wanted.current = 'camera';
      setCamera('refused');
    } finally {
      picking.current = false;
    }
    screen.current?.stop();
    screen.current = null;
    setShared(null);
    setLost(false);
    setSource('camera');
  };

  const changeArea = (next: Area | null) => {
    const s = screen.current;
    if (!s) return;
    void put(s.setArea(next)).catch(() => undefined);
    setArea(s.area());
  };

  const changeLevels = (next: Levels) => {
    setLevels(next);
    setMuted(!next.micOn);
    void screen.current?.setLevels(next).then((ok) => {
      if (ok) return;
      setLevels((l) => ({ ...l, micOn: false }));
      setMuted(true);
      toastError(t('live.screenMicRefused'));
    });
  };

  const flip = async () => {
    const to: Facing = facing === 'user' ? 'environment' : 'user';
    // Phones open one camera at a time: the old one goes off first.
    const old = media.current;
    recorder.current?.stop();
    old?.getVideoTracks().forEach((x) => {
      x.stop();
    });
    const take = async (f: Facing) => {
      const m = await openCamera(f);
      m.getAudioTracks().forEach((x) => {
        x.enabled = !muted;
      });
      await put(m);
      stopTracks(old);
      setFacing(f);
    };
    try {
      await take(to);
    } catch {
      await take(facing).catch(() => {
        toastError(t('live.cameraLost'));
      });
    }
  };

  const leave = () => {
    if (step === 'live') setAsking(true);
    else void navigate('/khawater', { replace: true });
  };

  const poll = drawing ? null : (state?.poll ?? null);
  const before = step === 'ready' || step === 'count' || step === 'starting';
  // On the air a wide screen stands under the top bar, clear of the comments and the tools.
  const up = source === 'screen' && step === 'live' && ratio > 1;
  const place = up
    ? 'absolute inset-x-0 top-[calc(env(safe-area-inset-top)+88px)] h-[calc(100%-env(safe-area-inset-top)-88px)] w-full'
    : 'absolute inset-0 size-full';
  const faceTools =
    source !== 'screen' ? null : !face ? (
      <button
        type="button"
        onClick={() => void changeFace(true)}
        className="flex h-11 items-center gap-2 self-center rounded-pill bg-white px-5 text-sm font-bold text-[#0f2420]"
      >
        <LiveIcon name="camera" />
        {t('live.faceShow')}
      </button>
    ) : faceLook ? (
      <div
        role="group"
        aria-label={t('live.face')}
        // A slide of the size is not a swipe of the comments.
        onPointerDown={(e) => {
          e.stopPropagation();
        }}
        className="rounded-3xl border border-[#1f5f52] bg-stage p-3 pb-1"
      >
        <FaceLook bubble={bubble} ratio={ratio} onChange={changeBubble}>
          <button
            type="button"
            aria-label={t('live.faceHide')}
            onClick={() => void changeFace(false)}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-[#2a4d47]"
          >
            <LiveIcon name="close" size={20} />
          </button>
        </FaceLook>
      </div>
    ) : null;
  const end = (
    <button
      type="button"
      onClick={leave}
      aria-label={t('live.end')}
      className="h-11 shrink-0 rounded-pill bg-[#d6002b] px-4 text-sm font-bold text-white"
    >
      {t('live.endShort')}
    </button>
  );
  const flipButton = (look: string) => (
    <button
      type="button"
      className={look}
      aria-label={t('live.flip')}
      disabled={!ready}
      onClick={() => void flip()}
    >
      <LiveIcon name="flip" />
    </button>
  );
  const mute = (off: boolean) => {
    if (source === 'screen') {
      changeLevels({ ...levels, micOn: !off });
      return;
    }
    media.current?.getAudioTracks().forEach((x) => {
      x.enabled = !off;
    });
    setMuted(off);
  };
  const muteButton = (look: string) => (
    <button
      type="button"
      className={cn(look, muted && 'bg-white! text-[#a8001f]!')}
      aria-pressed={muted}
      aria-label={t('live.mute')}
      disabled={!ready}
      onClick={() => {
        mute(!muted);
      }}
    >
      <LiveIcon name={muted ? 'micOff' : 'mic'} />
    </button>
  );
  return (
    <section
      aria-label={t('live.start')}
      style={box}
      {...layer}
      onPointerDown={(e) => {
        // Anywhere else puts its tools away: they may be over the face.
        if (faceLook) setFaceLook(false);
        layer.onPointerDown(e);
      }}
      className="fw-live fixed inset-x-0 top-0 z-40 flex h-dvh touch-pan-y flex-col overflow-hidden bg-stage text-white"
    >
      <video
        ref={video}
        autoPlay
        muted
        playsInline
        aria-label={source === 'screen' ? t('live.screenPreview') : t('live.preview')}
        onResize={(e) => {
          const { videoWidth, videoHeight } = e.currentTarget;
          fitPicture(pc.current, videoWidth, videoHeight);
          if (videoHeight) setRatio(videoWidth / videoHeight);
          // A window pulled bigger or a phone turned: a recording keeps one size all along.
          if (stage === 'live' && source === 'screen' && !film.current) roll();
        }}
        className={cn(
          step === 'live' && drawing ? 'fw-hub' : place,
          source === 'screen'
            ? up
              ? 'object-contain object-top'
              : 'object-contain'
            : 'object-cover',
          source === 'camera' && facing === 'user' && '-scale-x-100',
          step === 'over' && 'hidden',
        )}
      />
      {step === 'over' || drawing ? null : <Scrim tall={before} />}
      {face && shared && !drawing && (step === 'ready' || step === 'live') ? (
        <div
          className={cn(
            place,
            'pointer-events-none grid [container-type:size]',
            up ? 'place-items-start justify-items-center' : 'place-items-center',
          )}
        >
          <div
            dir="ltr"
            className="relative"
            style={{
              width: `min(100cqw, calc(100cqh * ${String(ratio)}))`,
              aspectRatio: String(ratio),
            }}
          >
            <FaceHandle
              bubble={bubble}
              ratio={ratio}
              onChange={changeBubble}
              onTap={() => {
                // Before the broadcast the sheet has them, with room to move it.
                if (step === 'ready') setSheet('screen');
                else setFaceLook(!faceLook);
              }}
            />
          </div>
        </div>
      ) : null}
      {step === 'live' && drawing ? null : step === 'live' && state ? (
        <TopBar
          host={me}
          part={state.left / ((now.data?.minutes ?? 60) * 60)}
          viewers={state.viewers}
          title={
            <p className="truncate text-sm leading-tight font-bold tabular-nums">
              {t('live.left', { time: clock(state.left) })}
            </p>
          }
        >
          {id ? <Fans id={id} state={state} /> : null}
          {end}
        </TopBar>
      ) : (
        <header className="relative flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top)+12px)]">
          {step === 'live' ? (
            <>
              <span />
              {end}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={leave}
                aria-label={t('common.close')}
                className={ROUND}
              >
                <LiveIcon name="close" />
              </button>
              {step === 'ready' && ready ? (
                <span className="flex gap-2.5">
                  {muteButton(ROUND)}
                  {source === 'camera' ? flipButton(ROUND) : null}
                </span>
              ) : null}
            </>
          )}
        </header>
      )}
      {now.data?.open === false && allowed && step !== 'over' && !drawing ? (
        <p
          role="status"
          className="relative mx-4 mt-2 rounded-2xl bg-[#f2b100] px-3 py-2 text-sm font-bold text-[#2a2000]"
        >
          {t('live.closed')}
        </p>
      ) : null}
      {step === 'live' && !drawing ? (
        <>
          <PinnedNote text={state?.note} />
          <GoalBar goal={state?.goal} />
        </>
      ) : null}
      {step === 'live' && id && state ? (
        <VoiceStrips
          className={drawing ? 'order-2 mb-2' : 'mt-2'}
          stream={id}
          speakers={state.speakers}
          mic={undefined}
          onVoice={(member, sound) => {
            mix.current?.voice(member, sound);
          }}
          silent={silent}
          onSilent={() => {
            setSilent(true);
          }}
          onRemove={(s) => {
            letSpeak(phone, id, s.id, false).then(
              () => void refresh(),
              (e: unknown) => {
                toastError(errorText(e));
              },
            );
          }}
        />
      ) : null}
      {step === 'live' ? <Floating items={floats} /> : null}
      {step === 'live' && id && drawing ? (
        <DrawScreen
          prize={drawing}
          viewers={state?.viewers ?? 0}
          second={state?.second}
          host={{ id, refresh, again: state?.again ?? false }}
          sceneRef={scene}
        />
      ) : null}
      {step === 'live' && !drawing ? (
        <div className="fw-room pointer-events-none relative flex min-h-0 flex-1 flex-col items-end justify-between pt-2">
          {id && prize ? <PrizeOffer prize={prize} host={{ id, refresh }} /> : <span />}
          {hidden ? (
            <div className="mb-3 self-start">
              <ChatToggle hidden unread={unread} edge onClick={toggleChat} />
            </div>
          ) : null}
        </div>
      ) : null}

      <div
        className={cn(
          'relative order-3 flex flex-col justify-end gap-3 px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]',
          step !== 'live' && 'min-h-0 flex-1',
        )}
      >
        {now.isError || (now.data && !allowed) ? (
          <p className="m-auto rounded-2xl bg-stage/85 p-4 text-center font-bold">
            {now.isError ? errorText(now.error) : t('live.notAllowed')}
          </p>
        ) : step === 'over' ? (
          <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-6 overflow-y-auto pt-4">
            <div className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <h2 className="fs-26 leading-snug font-extrabold">{t('live.overHost')}</h2>
                <p className="text-mint">
                  {stopped
                    ? t('live.byGuard')
                    : state?.ended_by === 'admin'
                      ? t('live.byAdmin')
                      : state?.ended_by === 'limit'
                        ? t('live.byLimit')
                        : title.trim()}
                </p>
              </div>
              <WheelFace card={me} size={92} />
            </div>
            <dl aria-label={t('live.overHostTitle')} className="grid grid-cols-2 gap-x-3 gap-y-5">
              {[
                [t('live.peakLabel'), state?.peak ?? 0] as const,
                [
                  t('live.taps'),
                  Object.values(state?.reactions ?? {}).reduce((a, b) => a + b, 0),
                ] as const,
                ...(last ? [[t('live.joinedDraw'), last.joined] as const] : []),
                ...(state && state.sold > 0 ? [[t('live.soldLabel'), state.sold] as const] : []),
                ...(talked.size > 0 ? [[t('live.talked'), talked.size] as const] : []),
              ].map(([label, n]) => (
                <div key={label} className="flex flex-col-reverse justify-end">
                  <dt className="text-sm text-mint">{label}</dt>
                  <dd className="fs-28 leading-tight font-extrabold tabular-nums">
                    {formatCount(n)}
                  </dd>
                </div>
              ))}
            </dl>
            {last?.status === 'drawn' && last.winners.length > 0 ? (
              <p className="rounded-3xl bg-[#f2b100] px-5 py-4 text-lg font-bold text-[#2a2000]">
                {t('live.wonLine', {
                  name: last.winners.map((w) => w.name).join('، '),
                  title: last.title,
                })}
              </p>
            ) : null}
            {clips.waiting + clips.saved + clips.failed > 0 ? (
              <p
                role="status"
                className="flex items-center gap-3 rounded-3xl bg-white/12 px-4 py-3.5 text-sm font-semibold"
              >
                <LiveIcon name="reel" size={28} />
                <span className="min-w-0">
                  {clips.waiting > 0
                    ? t('live.clipSaving')
                    : clips.failed > 0
                      ? t('live.clipFailed', { n: clips.failed })
                      : t('live.clipSaved', { n: clips.saved })}
                </span>
              </p>
            ) : null}
            <div className="mt-auto flex shrink-0 flex-col gap-2.5">
              {id && state && state.fans.length > 0 && !state.gifted && !gifted ? (
                <button
                  type="button"
                  onClick={() => {
                    setSheet('fans');
                  }}
                  className="h-14 w-full rounded-pill bg-[#f2b100] text-lg font-bold text-[#2a2000]"
                >
                  {t('live.fanGift')}
                </button>
              ) : null}
              {id ? (
                <Link
                  to={`/my-lives/${id}`}
                  className="grid h-13 w-full place-items-center rounded-pill bg-white/15 font-bold"
                >
                  {t('live.summaryOpen')}
                </Link>
              ) : null}
              <p className="text-center text-sm text-mint">{t('live.statsWhere')}</p>
              <button
                type="button"
                onClick={leave}
                className="h-14 w-full shrink-0 rounded-pill bg-white text-lg font-bold text-[#0f2420]"
              >
                {t('live.back')}
              </button>
            </div>
          </div>
        ) : source === 'camera' && camera === 'refused' ? (
          <div className="m-auto flex max-w-xs flex-col items-center gap-3 rounded-3xl bg-stage/85 p-5 text-center">
            <p className="font-bold">{t('live.cameraRefused')}</p>
            {Capacitor.isNativePlatform() ? (
              <p className="text-sm">{t('live.cameraInApp')}</p>
            ) : null}
            <Button
              size="lg"
              onClick={() => {
                setCamera('asking');
                start();
              }}
            >
              {t('live.again')}
            </Button>
            {support === 'yes' ? (
              <Button size="lg" onClick={() => void pickScreen()}>
                {t('live.sourceScreen')}
              </Button>
            ) : null}
          </div>
        ) : step === 'live' ? (
          <>
            {silent ? (
              <button
                type="button"
                onClick={() => {
                  setSilent(false);
                }}
                className="flex h-12 items-center gap-2 self-center rounded-pill bg-white px-5 font-bold text-[#0f2420]"
              >
                <LiveIcon name="sound" />
                {t('live.unmute')}
              </button>
            ) : null}
            {drawing ? null : faceTools}
            {lost ? (
              <button
                type="button"
                onClick={() => void pickScreen()}
                className="flex h-12 items-center gap-2 self-center rounded-pill bg-white px-4 text-sm font-bold whitespace-nowrap text-[#a8001f]"
              >
                <LiveIcon name="screen" />
                {t('live.screenStopped')}
              </button>
            ) : null}
            {muted && source === 'camera' ? (
              <button
                type="button"
                onClick={() => {
                  mute(false);
                }}
                className="flex h-12 items-center gap-2 self-center rounded-pill bg-white px-4 text-sm font-bold whitespace-nowrap text-[#a8001f]"
              >
                <LiveIcon name="micOff" />
                {t('live.youAreMuted')}
              </button>
            ) : null}
            {state && state.asks > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSheet('guests');
                }}
                className="h-11 self-start rounded-pill bg-[#f2b100] px-4 text-sm font-bold text-[#2a2000]"
              >
                {t('live.guestAsks', { n: state.asks })}
              </button>
            ) : null}
            {id && poll ? (
              <PollCard key={poll.id} id={id} poll={poll} host onDone={() => void refresh()} />
            ) : null}
            {id ? (
              <div ref={chat} hidden={hidden}>
                <LiveChat
                  id={id}
                  comments={comments}
                  manage
                  refresh={refresh}
                  drop={drop}
                  faces={faces}
                  room={drawing ? 'line' : poll ? 'some' : 'full'}
                  rail={
                    <>
                      {drawing ? null : (
                        <button
                          type="button"
                          className={ROUND}
                          aria-label={t('live.share')}
                          onClick={() => void share({ id, title: title.trim(), name })}
                        >
                          <LiveIcon name="share" />
                        </button>
                      )}
                      <ChatToggle hidden={false} unread={0} onClick={toggleChat} />
                    </>
                  }
                />
              </div>
            ) : null}
            <div
              className={cn(
                'flex justify-between',
                // One more tool: a small phone has no room for it at their full size.
                support === 'yes' && source === 'camera' ? '[&_button]:size-11' : 'gap-1',
              )}
            >
              {drawing ? null : (
                <Tool label={t('live.toolGift')}>
                  <ToolButton
                    icon="gift"
                    label={t('live.giftTitle')}
                    on={Boolean(state?.coupon ?? state?.prize)}
                    onClick={() => {
                      setSheet('coupon');
                    }}
                  />
                </Tool>
              )}
              {state && state.speak_max > 0 ? (
                <Tool label={t('live.toolGuests')}>
                  <ToolButton
                    icon="people"
                    label={
                      state.asks > 0 ? t('live.guestsAsk', { n: state.asks }) : t('live.guests')
                    }
                    badge={state.asks}
                    onClick={() => {
                      setSheet('guests');
                    }}
                  />
                </Tool>
              ) : null}
              {drawing ? null : (
                <Tool label={t('live.toolPin')}>
                  <ToolButton
                    icon="pin"
                    label={t('live.noteTitle')}
                    on={Boolean(state?.note)}
                    onClick={() => {
                      setSheet('note');
                    }}
                  />
                </Tool>
              )}
              {drawing ? null : (
                <Tool label={t('live.toolPoll')}>
                  <ToolButton
                    icon="poll"
                    label={t('live.pollTitle')}
                    on={state?.poll?.open ?? false}
                    onClick={() => {
                      setSheet('poll');
                    }}
                  />
                </Tool>
              )}
              <Tool label={t('live.toolMic')}>{muteButton(TOOL)}</Tool>
              {source === 'camera' ? (
                <Tool label={t('live.toolFlip')}>{flipButton(TOOL)}</Tool>
              ) : null}
              {support === 'yes' ? (
                <Tool label={t('live.toolScreen')}>
                  <ToolButton
                    icon="screen"
                    label={shared ? t('live.screenSettings') : t('live.sourceScreen')}
                    on={shared !== null && !lost}
                    onClick={() => {
                      if (shared && !lost) setSheet('screen');
                      else void pickScreen();
                    }}
                  />
                </Tool>
              ) : null}
              {drawing && hidden ? (
                <Tool label={t('live.toolChat')}>
                  <ChatToggle hidden unread={unread} onClick={toggleChat} />
                </Tool>
              ) : null}
            </div>
          </>
        ) : step === 'ready' ? (
          <form
            className="mx-auto flex w-full max-w-md flex-col gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) begin();
            }}
          >
            <h2 className="fs-28 leading-snug font-extrabold">{t('live.ask')}</h2>
            <input
              value={title}
              maxLength={80}
              aria-label={t('live.title')}
              placeholder={t('live.title')}
              onChange={(e) => {
                setTitle(e.target.value);
              }}
              className="h-14 rounded-[18px] border-2 border-white/40 bg-stage/80 px-4 text-base text-white outline-none placeholder:text-white/85 focus:border-white"
            />
            <div role="group" aria-label={t('live.sourceLabel')} className="flex gap-2.5">
              {(['camera', 'screen'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={source === s}
                  onClick={() => {
                    if (s === 'camera') void toCamera();
                    else if (support === 'yes') {
                      if (source === 'camera') void pickScreen();
                    } else setWhy(support);
                  }}
                  className={cn(
                    'flex h-12 flex-1 items-center justify-center gap-2 rounded-pill text-sm font-bold',
                    source === s ? 'bg-white text-[#0f2420]' : 'bg-[#2a4d47] text-white',
                  )}
                >
                  <LiveIcon name={s === 'camera' ? 'flip' : 'screen'} size={20} />
                  {s === 'camera' ? t('live.sourceCamera') : t('live.sourceScreen')}
                </button>
              ))}
            </div>
            {why ? (
              <p role="status" className="rounded-2xl bg-white/12 px-4 py-3 text-sm">
                {t(WHY[why])}
              </p>
            ) : support === 'yes' && source === 'camera' ? (
              <p className="text-xs text-mint">
                {phoneCanShare() ? t('live.screenPickPhone') : t('live.screenPickHint')}
              </p>
            ) : null}
            {source === 'screen' ? (
              <>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (lost) void pickScreen();
                      else setSheet('screen');
                    }}
                    className="h-12 flex-1 rounded-pill bg-white/15 font-bold"
                  >
                    {lost ? t('live.screenStopped') : t('live.screenSettings')}
                  </button>
                  {lost ? null : (
                    <button
                      type="button"
                      onClick={() => void changeFace(!face)}
                      className={cn(
                        'h-12 flex-1 rounded-pill font-bold',
                        face ? 'bg-white text-[#0f2420]' : 'bg-white/15',
                      )}
                    >
                      {face ? t('live.faceHide') : t('live.faceShow')}
                    </button>
                  )}
                </div>
                <p className="text-xs text-mint">{t('live.screenSeen')}</p>
              </>
            ) : null}
            {choices.length > 0 ? (
              <label className="flex min-h-14 items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/12">
                  <LiveIcon name="gift" />
                </span>
                <span className="min-w-0 flex-1 text-sm font-semibold">{t('live.prizeFirst')}</span>
                <select
                  value={first}
                  onChange={(e) => {
                    setFirst(e.target.value);
                  }}
                  className="h-11 min-w-0 flex-[1.4] rounded-pill bg-[#2a4d47] px-3 text-sm font-semibold text-white"
                >
                  <option value="">{t('live.noPrize')}</option>
                  {choices.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {canKeep ? (
              <label className="relative flex min-h-14 items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/12">
                  <LiveIcon name="reel" />
                </span>
                <span className="min-w-0 flex-1 text-sm font-semibold">
                  {t('live.keep')}
                  <span className="block text-xs font-normal text-mint">{t('live.keepHint')}</span>
                </span>
                <input
                  type="checkbox"
                  checked={keep}
                  onChange={(e) => {
                    setKeep(e.target.checked);
                  }}
                  className="relative h-7.5 w-12.5 shrink-0 appearance-none rounded-pill bg-white/30 transition-colors before:absolute before:start-[3px] before:top-[3px] before:size-6 before:rounded-full before:bg-white before:transition-transform checked:bg-[#1fbf8f] checked:before:translate-x-5 rtl:checked:before:-translate-x-5"
                />
              </label>
            ) : null}
            <div className="mt-1 flex gap-2.5">
              <button
                type="submit"
                disabled={!ready || lost}
                className="h-15 flex-1 rounded-pill bg-[#d6002b] text-lg font-bold text-white"
              >
                {source === 'camera' && camera === 'asking' ? t('live.opening') : t('live.go')}
              </button>
              <button
                type="button"
                aria-label={t('live.plan')}
                onClick={() => {
                  setSheet('plan');
                }}
                className="grid size-15 shrink-0 place-items-center rounded-full bg-[#2a4d47]"
              >
                <LiveIcon name="calendar" size={24} />
              </button>
            </div>
            <p className="text-center text-xs text-mint">
              {t('live.rules', { n: now.data?.minutes ?? 60 })}
            </p>
          </form>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-end gap-6 text-center">
            <div aria-hidden className="absolute inset-x-0 -inset-y-40 bg-stage/75" />
            <div className="relative m-auto flex flex-col items-center gap-6">
              <Ring size={220} part={step === 'count' ? count / 3 : 0} className="text-[#f2b100]">
                <b
                  key={count}
                  role="timer"
                  className="fw-count text-[128px] leading-none font-extrabold text-white"
                >
                  {step === 'count' ? count : ''}
                </b>
              </Ring>
              <p role="status" className="text-2xl font-bold">
                {step === 'count' ? t('live.soon') : t('live.starting')}
              </p>
              <p className="text-mint">
                {source === 'screen' ? t('live.screenSoon') : t('live.soonHint')}
              </p>
            </div>
            {step === 'count' ? (
              <button
                type="button"
                onClick={() => {
                  setStep('ready');
                }}
                className="relative h-13 w-full max-w-md rounded-pill bg-white/15 font-bold"
              >
                {t('live.notYet')}
              </button>
            ) : (
              <span className="h-13" />
            )}
          </div>
        )}
      </div>
      {id ? (
        <GiftFans
          id={id}
          open={sheet === 'fans'}
          onClose={closeSheet}
          onDone={() => {
            setGifted(true);
          }}
        />
      ) : null}
      <ScreenPanel
        open={sheet === 'screen' && step !== 'over'}
        shared={shared}
        area={area}
        levels={levels}
        face={face}
        bubble={bubble}
        onFace={(on) => void changeFace(on)}
        onBubble={changeBubble}
        onArea={changeArea}
        onLevels={changeLevels}
        onPick={() => void pickScreen()}
        onCamera={() => void toCamera()}
        onClose={closeSheet}
      />
      <PlanSheet open={sheet === 'plan'} title={title} onClose={closeSheet} />
      {id && step === 'live' ? (
        <>
          <NoteEditor
            key={state?.note}
            id={id}
            open={sheet === 'note'}
            text={state?.note ?? ''}
            onClose={closeSheet}
            onDone={() => void refresh()}
          />
          <GuestsSheet
            id={id}
            open={sheet === 'guests'}
            max={state?.speak_max ?? 2}
            onClose={closeSheet}
            onDone={() => void refresh()}
          />
          <PollEditor
            id={id}
            open={sheet === 'poll'}
            onClose={closeSheet}
            onDone={() => void refresh()}
          />
          <GiftPicker
            id={id}
            open={sheet === 'coupon'}
            state={state}
            onClose={closeSheet}
            onDone={() => void refresh()}
          />
        </>
      ) : null}
      <ConfirmSheet
        open={asking && step === 'live'}
        title={t('live.endTitle')}
        confirmLabel={t('live.end')}
        danger
        onConfirm={finish}
        onClose={() => {
          setAsking(false);
        }}
      />
    </section>
  );
}

const TOOL =
  'grid size-12 place-items-center rounded-full bg-[#2a4d47] text-white hover:bg-[#3a5f58]';

/** One of the host's tools with its name under it (its button has a full label of its own). */
function Tool({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 text-xs font-semibold">
      {children}
      <span aria-hidden>{label}</span>
    </div>
  );
}

function ToolButton({
  icon,
  label,
  on = false,
  badge = 0,
  onClick,
}: {
  icon: LiveIconName;
  label: string;
  on?: boolean;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(TOOL, 'relative', on && 'ring-2 ring-[#f2b100]')}
    >
      <LiveIcon name={icon} />
      {badge > 0 ? (
        <span
          aria-hidden
          className="absolute -end-1 -top-1 min-w-5 rounded-pill bg-[#f2b100] px-1 text-xs font-bold text-[#2a2000]"
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}
