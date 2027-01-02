import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { loadSound, soundLine, type Sound } from '@/api/sounds';
import { cn } from '@/components/ui/cn';
import { clock } from '@/lib/wheel';
import { toastError } from '@/components/ui/toast';
import { CompressCanceled, targetSize } from '@/features/admin/compressVideo';
import { MAX_SOURCE_VIDEO_BYTES, UploadProblem } from '@/features/admin/media';
import { finishVideo, prepareStory, STORY_CAPTION_MAX, type PreparedStory } from '../stories/media';
import { createMixer, type Mixer } from './mixer';
import { canRender, renderVideo } from './renderVideo';
import { SoundPanel, type Volumes } from './SoundPanel';
import { TextPanel } from './TextPanel';
import { TextStage } from './TextStage';
import { firstTrim, isWhole, MAX_PART, type Trim } from './trim';
import { TrimStrip } from './TrimStrip';
import { TEXTS_MAX, type VideoText } from './videoText';

const tool =
  'grid size-11 place-items-center rounded-full text-lg font-extrabold text-white disabled:opacity-40';

/**
 * A picked video, before it is published: cut a part of it (a minute at most, like WhatsApp), add a
 * sound, write on it. The phone makes the finished file when «انشر» is pressed.
 */
export function VideoEditor({
  file,
  post,
  onPublish,
  onClose,
}: {
  file: File;
  /** Picked beside «بتفكر في إيه»: a reel. Otherwise a «حالة», and a reel too if asked. */
  post: boolean;
  /** Uploads it. Rejects, after saying why, when it could not. */
  onPublish: (ready: PreparedStory, caption: string, asPost: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  const [facts, setFacts] = useState<{ duration: number; w: number; h: number } | null>(null);
  const [trim, setTrim] = useState<Trim>({ start: 0, end: 0 });
  const [texts, setTexts] = useState<VideoText[]>([]);
  const [panel, setPanel] = useState<'sound' | number | null>(null);
  const [sound, setSound] = useState<{ it: Sound; file: ArrayBuffer | null } | null>(null);
  const [volumes, setVolumes] = useState<Volumes>({ video: 100, sound: 80 });
  const [playing, setPlaying] = useState(false);
  const [caption, setCaption] = useState('');
  const [asPost, setAsPost] = useState(true);
  /** 0 to 1 while the phone makes the video; 'up' while it goes up. */
  const [step, setStep] = useState<number | 'up' | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const head = useRef<HTMLSpanElement>(null);
  const mixer = useRef<Mixer | null>(null);
  const work = useRef<AbortController | null>(null);
  const nextText = useRef(1);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const tools = canRender();
  const busy = step !== null;
  const text = typeof panel === 'number' ? texts.find((x) => x.id === panel) : undefined;

  useEffect(
    () => () => {
      work.current?.abort();
      mixer.current?.close();
      URL.revokeObjectURL(url);
    },
    [url],
  );

  // How much room the picture has: less when a panel is open or the keyboard is up.
  const area = useCallback((box: HTMLDivElement | null) => {
    if (!box) return;
    const seen = new ResizeObserver(() => {
      setRoom({ w: box.clientWidth, h: box.clientHeight });
    });
    seen.observe(box);
    return () => {
      seen.disconnect();
    };
  }, []);

  const play = (from?: number) => {
    const v = video.current;
    if (!v) return;
    if (from !== undefined) v.currentTime = from;
    v.play().catch(() => {
      // Not allowed to make a sound before a tap: silent until one.
      v.muted = true;
      v.play().catch(() => undefined);
    });
  };

  // It plays round and round inside the chosen part, with the white line on the film.
  const turn = useEffectEvent(() => {
    const v = video.current;
    if (!v || !facts) return;
    if (v.ended || v.currentTime >= trim.end || v.currentTime < trim.start - 0.3) {
      v.currentTime = trim.start;
      if (v.ended) play();
      mixer.current?.play(0);
    }
    if (head.current) {
      head.current.style.insetInlineStart = `${String((v.currentTime / facts.duration) * 100)}%`;
    }
  });
  useEffect(() => {
    if (!playing) return;
    let id = requestAnimationFrame(function again() {
      turn();
      id = requestAnimationFrame(again);
    });
    return () => {
      cancelAnimationFrame(id);
    };
  }, [playing]);

  useEffect(() => {
    mixer.current?.setVolumes(volumes.video / 100, volumes.sound / 100);
    // Before the sound list was ever opened the video plays by itself.
    if (!mixer.current && video.current) video.current.volume = volumes.video / 100;
  }, [volumes]);

  const measure = () => {
    const v = video.current;
    if (!v || facts) return;
    if (!Number.isFinite(v.duration)) {
      // A video recorded by a browser does not say how long it is until its end is asked for.
      v.currentTime = 1e7;
      return;
    }
    if (v.videoWidth === 0 || v.duration <= 0) {
      toastError(t('khawater.stories.problems.badVideo'));
      onClose();
      return;
    }
    setFacts({ duration: v.duration, w: v.videoWidth, h: v.videoHeight });
    setTrim(firstTrim(v.duration));
    play(0);
  };

  const toggle = () => {
    const v = video.current;
    if (!v || busy) return;
    if (v.muted) {
      v.muted = false;
      if (!v.paused) return;
    }
    if (v.paused) play();
    else v.pause();
  };

  const openSound = () => {
    const v = video.current;
    if (v && !mixer.current) {
      v.volume = 1;
      mixer.current = createMixer(v);
      mixer.current.setVolumes(volumes.video / 100, volumes.sound / 100);
    }
    if (v) v.muted = false;
    setPanel(panel === 'sound' ? null : 'sound');
  };

  const latest = useRef(0);
  const choose = (s: Sound | null) => {
    const mine = ++latest.current;
    if (!s) {
      setSound(null);
      setVolumes((x) => ({ ...x, video: 100 }));
      void mixer.current?.setSound(null);
      return;
    }
    // The first sound added: the video's own goes down under it.
    if (!sound) setVolumes({ video: 30, sound: 80 });
    setSound({ it: s, file: null });
    void mixer.current?.setSound(null);
    loadSound(s.url)
      .then(async (bytes) => {
        if (latest.current !== mine) return;
        await mixer.current?.setSound(bytes);
        if (latest.current !== mine) return;
        setSound({ it: s, file: bytes });
        play(trim.start);
        mixer.current?.play(0);
      })
      .catch(() => {
        if (latest.current !== mine) return;
        setSound(null);
        setVolumes((x) => ({ ...x, video: 100 }));
        toastError(t('khawater.editor.soundFailed'));
      });
  };

  const change = (next: VideoText) => {
    setTexts((all) => all.map((x) => (x.id === next.id ? next : x)));
  };
  /** Closes a panel; words left empty go. */
  const closePanel = () => {
    setTexts((all) => all.filter((x) => x.text.trim()));
    setPanel(null);
  };
  const openText = () => {
    if (text) {
      closePanel();
      return;
    }
    const id = nextText.current++;
    setTexts((all) => [
      ...all.filter((x) => x.text.trim()),
      { id, text: '', style: 'fill', colour: '#f2b100', x: 0.5, y: 0.5, scale: 1, angle: 0 },
    ]);
    setPanel(id);
  };

  const make = async (signal: AbortSignal): Promise<PreparedStory> => {
    if (!facts) throw new UploadProblem('badVideo');
    const plain =
      texts.length === 0 &&
      !sound &&
      volumes.video === 100 &&
      isWhole(trim, facts.duration) &&
      file.size <= MAX_SOURCE_VIDEO_BYTES;
    if (plain || !tools) return prepareStory(file, setStep, signal);
    const made = await renderVideo(
      file,
      {
        trim,
        texts,
        sound: sound?.file ?? null,
        soundVolume: volumes.sound / 100,
        videoVolume: volumes.video / 100,
      },
      { onProgress: setStep, signal },
    );
    if (!made) throw new EditFailed();
    return finishVideo(made, 'mp4');
  };

  // Whose sound it is goes under the video, unless it was turned all the way down.
  const line = sound && volumes.sound > 0 ? soundLine(sound.it) : '';
  const captionMax = STORY_CAPTION_MAX - (line ? line.length + 1 : 0);

  const publish = async () => {
    if (busy || !facts) return;
    const ctrl = new AbortController();
    work.current = ctrl;
    video.current?.pause();
    setStep(0);
    try {
      const ready = await make(ctrl.signal);
      if (ctrl.signal.aborted) return;
      setStep('up');
      await onPublish(
        ready,
        [caption.slice(0, captionMax).trim(), line].filter(Boolean).join('\n'),
        post || asPost,
      );
    } catch (e) {
      if (e instanceof CompressCanceled || ctrl.signal.aborted) return;
      if (e instanceof UploadProblem) toastError(t(`khawater.stories.problems.${e.kind}`));
      else if (e instanceof EditFailed) toastError(t('khawater.editor.failed'));
      setStep(null);
    }
  };

  const made = facts ? targetSize(facts.w, facts.h) : { width: 1, height: 1 };
  const k = facts ? Math.min(room.w / facts.w, room.h / facts.h) : 0;
  const waiting = sound !== null && sound.file === null;
  return (
    <Dialog.Root
      open
      onOpenChange={(o) => {
        // Nothing can take back a file that is on its way up.
        if (!o && step !== 'up') onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
          className="fixed inset-0 z-50 mx-auto flex max-w-lg flex-col bg-black text-white outline-none"
        >
          <Dialog.Title className="sr-only">
            {t(post ? 'khawater.video.title' : 'khawater.stories.newTitle')}
          </Dialog.Title>
          <div className="absolute inset-x-0 top-0 z-10 flex justify-between px-4 pt-[calc(env(safe-area-inset-top)+14px)]">
            <Dialog.Close
              aria-label={t('common.close')}
              disabled={step === 'up'}
              className={cn(tool, 'bg-black/60 ring-1 ring-white/25')}
            >
              <span aria-hidden>✕</span>
            </Dialog.Close>
            {tools ? (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  aria-label={t('khawater.editor.sound')}
                  aria-pressed={panel === 'sound'}
                  disabled={!facts || busy}
                  onClick={openSound}
                  className={cn(
                    tool,
                    panel === 'sound' || sound
                      ? 'bg-[#00826a]'
                      : 'bg-black/60 ring-1 ring-white/25',
                  )}
                >
                  <span aria-hidden>🎵</span>
                </button>
                <button
                  type="button"
                  aria-label={t('khawater.editor.text')}
                  aria-pressed={text !== undefined}
                  disabled={!facts || busy || (!text && texts.length >= TEXTS_MAX)}
                  onClick={openText}
                  className={cn(tool, text ? 'bg-[#00826a]' : 'bg-black/60 ring-1 ring-white/25')}
                >
                  <span aria-hidden>Aa</span>
                </button>
              </div>
            ) : null}
          </div>
          {tools && facts && facts.duration > MAX_PART + 0.5 && panel === null && !busy ? (
            <p className="pointer-events-none absolute inset-x-0 top-[calc(env(safe-area-inset-top)+70px)] z-10 mx-auto w-fit rounded-pill bg-black/65 px-4 py-2 text-sm font-bold">
              {t('khawater.editor.long', { time: clock(facts.duration) })}
            </p>
          ) : null}

          <div ref={area} className="grid min-h-0 flex-1 place-items-center overflow-hidden">
            <div
              dir="ltr"
              style={facts ? { width: facts.w * k, height: facts.h * k } : undefined}
              className={cn(!facts && 'size-full opacity-0')}
            >
              <TextStage
                texts={texts}
                active={text?.id ?? null}
                video={{ w: made.width, h: made.height }}
                onChange={change}
                onOpen={(id) => {
                  if (!busy) setPanel(id);
                }}
                onTap={toggle}
              >
                <video
                  ref={video}
                  src={url}
                  aria-label={t('khawater.stories.preview')}
                  className="size-full"
                  playsInline
                  preload="auto"
                  onLoadedMetadata={measure}
                  onDurationChange={measure}
                  onPlay={() => {
                    setPlaying(true);
                    mixer.current?.play((video.current?.currentTime ?? 0) - trim.start);
                  }}
                  onPause={() => {
                    setPlaying(false);
                    mixer.current?.pause();
                  }}
                  onEnded={() => {
                    if (!busy) play(trim.start);
                  }}
                  onError={() => {
                    toastError(t('khawater.stories.problems.badVideo'));
                    onClose();
                  }}
                />
              </TextStage>
            </div>
          </div>

          {!facts ? (
            <p role="status" className="pb-16 text-center text-sm text-white/80">
              {t('khawater.stories.preparing')}
            </p>
          ) : panel === 'sound' ? (
            <SoundPanel
              chosen={sound?.it ?? null}
              loading={waiting}
              playing={playing && !waiting}
              volumes={volumes}
              onChoose={choose}
              onToggle={toggle}
              onVolumes={setVolumes}
              onDone={closePanel}
            />
          ) : text ? (
            <TextPanel
              value={text}
              onChange={change}
              onRemove={() => {
                setTexts((all) => all.filter((x) => x.id !== text.id));
                setPanel(null);
              }}
              onDone={closePanel}
            />
          ) : (
            <div className="flex flex-col gap-3 bg-[#06201b] px-4 pt-4 pb-[max(14px,env(safe-area-inset-bottom))]">
              {busy ? (
                <div role="status" className="flex flex-col gap-2 py-4 text-center text-sm">
                  {step === 'up'
                    ? t('khawater.stories.posting')
                    : t('khawater.editor.making', { n: Math.round(step * 100) })}
                  <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-white/20">
                    <span
                      className={cn('block h-full bg-gold', step === 'up' && 'animate-pulse')}
                      style={{ width: `${String(step === 'up' ? 100 : Math.round(step * 100))}%` }}
                    />
                  </span>
                </div>
              ) : (
                <>
                  {tools ? (
                    <TrimStrip
                      url={url}
                      duration={facts.duration}
                      trim={trim}
                      head={head}
                      onHold={(held) => {
                        if (held) video.current?.pause();
                        else play(trim.start);
                      }}
                      onChange={(next, at) => {
                        setTrim(next);
                        if (video.current) video.current.currentTime = at;
                      }}
                    />
                  ) : null}
                  {post ? null : (
                    <label className="flex min-h-9 items-center gap-3 text-sm font-bold">
                      <input
                        type="checkbox"
                        checked={asPost}
                        onChange={(e) => {
                          setAsPost(e.target.checked);
                        }}
                        className="size-5 accent-wa"
                      />
                      {t('khawater.stories.asPost')}
                    </label>
                  )}
                  <form
                    className="flex gap-2.5"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void publish();
                    }}
                  >
                    <input
                      value={caption}
                      maxLength={captionMax}
                      onChange={(e) => {
                        setCaption(e.target.value);
                      }}
                      aria-label={t(post ? 'khawater.video.caption' : 'khawater.stories.caption')}
                      placeholder={t(post ? 'khawater.video.caption' : 'khawater.stories.caption')}
                      className="h-12 min-w-0 flex-1 rounded-pill bg-[#124a40] px-4 text-sm text-white placeholder:text-white/75"
                    />
                    <button
                      type="submit"
                      disabled={waiting}
                      className="h-12 shrink-0 rounded-pill bg-[#00826a] px-6 text-base font-extrabold disabled:opacity-50"
                    >
                      {t('khawater.editor.publish')}
                    </button>
                  </form>
                  <p className="text-xs text-white/75">
                    {t(post ? 'khawater.video.hint' : 'khawater.stories.hint')}
                  </p>
                </>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

class EditFailed extends Error {}
