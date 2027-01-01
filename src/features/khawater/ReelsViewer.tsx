import * as Dialog from '@radix-ui/react-dialog';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Post } from '@/api/posts';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { FollowButton } from '@/features/follows/FollowButton';
import { MemberFace } from '@/features/follows/MemberFace';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCompact } from '@/lib/format';
import { CommentsPanel } from './CommentsPanel';
import { isTall } from './photo';
import { PostMenu } from './PostMenu';
import { holdFeed, setFeedSound, useFeedSound } from './feed/videos';
import { holdRadio } from './radio/player';
import { ReelBar, ReelButtons } from './ReelControls';
import { reactionOf } from './reactions';
import { releaseReelVideo, takeReelVideo } from './reelVideos';
import { reelsOf, useReelsList } from './reelsList';
import { useSharePost } from './share';
import { usePostActions } from './usePostActions';
import { countView } from './views';

/** Two taps closer than this are a double tap (❤️), like the big apps. */
const DOUBLE_TAP_MS = 280;
/** The player's buttons leave by themselves while it plays. */
const CONTROLS_MS = 3000;

/**
 * The reels, one per screen from edge to edge: swipe up for the next one, down for the one
 * before (the list it was opened from, loading more at the end). The one on screen plays with
 * sound; a tap shows the player's buttons (pause, ten seconds back or on), a double tap gives it ❤️. The radio waits while it is open.
 */
export function ReelsViewer({ first, onClose }: { first: Post; onClose: () => void }) {
  const { t } = useTranslation();
  const list = useReelsList();
  const all = useMemo(() => (list ? reelsOf(list.posts) : []), [list]);
  // A wide video is not one of the reels: it opens by itself.
  const listed = all.some((p) => p.id === first.id);
  const posts = useMemo(() => (listed ? all : [first]), [listed, all, first]);
  const [activeId, setActiveId] = useState(first.id);
  const found = posts.findIndex((p) => p.id === activeId);
  const idx = found < 0 ? 0 : found;
  // Turned off in the feed by hand: off here too.
  const [muted, setMuted] = useState(() => useFeedSound.getState().sound === false);
  // A reel the phone would not play with sound (no touch yet): silent, that one only.
  const [silenced, setSilenced] = useState<string | null>(null);
  const activePost = posts[idx];
  const quietNow = muted || silenced === activePost?.id;
  const [comments, setComments] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const startAt = useRef(
    Math.max(
      0,
      posts.findIndex((p) => p.id === first.id),
    ),
  );

  // The portal mounts after this component: place the first reel once the list is on screen.
  const attach = useCallback((el: HTMLDivElement | null) => {
    if (el && !scroller.current) el.scrollTop = startAt.current * el.clientHeight;
    scroller.current = el;
  }, []);

  // A finger takes over from the keys.
  const forgetAim = () => {
    aim.current = null;
  };
  const onScroll = () => {
    const el = scroller.current;
    if (!el || el.clientHeight === 0) return;
    if (aim.current !== null && Math.abs(el.scrollTop - aim.current * el.clientHeight) < 2)
      aim.current = null;
    const p = posts[Math.round(el.scrollTop / el.clientHeight)];
    if (p && p.id !== activeId) setActiveId(p.id);
  };
  // The reel the keys last asked for: a second press while still moving goes one further.
  const aim = useRef<number | null>(null);
  const count = posts.length;
  const step = useCallback(
    (by: 1 | -1) => {
      const el = scroller.current;
      if (!el || el.clientHeight === 0) return;
      const from = aim.current ?? Math.round(el.scrollTop / el.clientHeight);
      const to = Math.min(count - 1, Math.max(0, from + by));
      aim.current = to;
      el.scrollTo({ top: to * el.clientHeight, behavior: 'smooth' });
    },
    [count],
  );

  // Near the end: the next page of the list.
  const more = listed && list?.hasMore ? list.more : null;
  useEffect(() => {
    if (more && idx >= posts.length - 2) more();
  }, [more, idx, posts.length]);

  // The radio pauses for the reels and comes back after them.
  useEffect(() => holdRadio(), []);
  useEffect(() => holdFeed(), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (comments) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        step(1);
      }
      if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        step(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [comments, step]);

  return (
    <Dialog.Root
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
          }}
          className="fw-fade-in fixed inset-0 z-50 mx-auto max-w-lg bg-black text-white outline-none select-none"
        >
          <Dialog.Title className="sr-only">{t('khawater.reel.title')}</Dialog.Title>

          <div
            ref={attach}
            onScroll={onScroll}
            onTouchStart={forgetAim}
            className="h-dvh snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {posts.map((p, i) => (
              <ReelSlide
                key={p.id}
                post={p}
                active={i === idx}
                held={comments !== null}
                near={Math.abs(i - idx) <= 1}
                quiet={muted || silenced === p.id}
                onSilenced={setSilenced}
                onComments={() => {
                  setComments(p.id);
                }}
                onLeave={onClose}
              />
            ))}
          </div>

          {/* On top of every reel, on the right: close, then the sound for all of them. */}
          <div
            dir="rtl"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-1 px-2 pt-[calc(env(safe-area-inset-top)+8px)]"
          >
            <Dialog.Close
              aria-label={t('common.close')}
              className="pointer-events-auto grid size-11 place-items-center rounded-full text-white drop-shadow-[0_1px_3px_rgb(0_0_0/0.6)] active:bg-white/15"
            >
              <CloseIcon />
            </Dialog.Close>
            <button
              type="button"
              aria-pressed={!quietNow}
              aria-label={quietNow ? t('khawater.stories.unmute') : t('khawater.stories.mute')}
              onClick={() => {
                // A touch here lets the phone play the sound.
                setSilenced(null);
                setMuted(!quietNow);
                // The same choice waits in the feed.
                setFeedSound(quietNow);
              }}
              className="pointer-events-auto grid size-11 place-items-center rounded-full text-white drop-shadow-[0_1px_3px_rgb(0_0_0/0.6)] active:bg-white/15"
            >
              <SoundIcon on={!quietNow} />
            </button>
          </div>

          <Sheet
            open={comments !== null}
            onOpenChange={(o) => {
              if (!o) setComments(null);
            }}
            title={t('khawater.reel.comments')}
          >
            {comments ? <CommentsPanel postId={comments} focus={0} /> : null}
          </Sheet>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ReelSlide({
  post,
  active,
  held,
  near,
  quiet,
  onSilenced,
  onComments,
  onLeave,
}: {
  post: Post;
  /** The reel on screen. */
  active: boolean;
  /** Something is open on top of it (the comments): wait, without starting over. */
  held: boolean;
  /** On screen or next to it: worth loading. */
  near: boolean;
  /** No sound: 🔇 for all, or this reel was refused sound. */
  quiet: boolean;
  onSilenced: (id: string) => void;
  onComments: () => void;
  onLeave: () => void;
}) {
  const { t } = useTranslation();
  const { react } = usePostActions(post);
  const share = useSharePost();
  const host = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const tapTimer = useRef<number | null>(null);
  const lastTap = useRef(0);
  const [paused, setPaused] = useState(false);
  // Bumped by each touch of the player's buttons, so their time starts again; 0 = hidden.
  const [controls, setControls] = useState(0);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(0);
  const [wide, setWide] = useState(!isTall(post.image_w, post.image_h));
  const [open, setOpen] = useState(false);
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number }[]>([]);
  // Back on screen: it plays again from the start.
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    if (!active) {
      setPaused(false);
      setControls(0);
      setAt(0);
    }
  }

  const reel = post.reel;
  const url = reel?.url ?? '';
  const poster = reel?.poster ?? '';
  const label = post.body || t('khawater.reel.of', { name: post.author.name });

  // One of the shared video elements, while this reel is on screen or next to it.
  useLayoutEffect(() => {
    const box = host.current;
    if (!near || !url || !box) return;
    const v = takeReelVideo(post.id);
    const onSize = () => {
      if (v.videoWidth > 0) setWide(!isTall(v.videoWidth, v.videoHeight));
    };
    const onTime = () => {
      setAt(v.currentTime);
    };
    // Infinity: a recording that was saved without its length.
    const onLength = () => {
      setLength(Number.isFinite(v.duration) ? v.duration : 0);
    };
    v.addEventListener('loadedmetadata', onSize);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('durationchange', onLength);
    if (poster) v.poster = poster;
    v.preload = 'metadata';
    v.src = url;
    box.append(v);
    video.current = v;
    return () => {
      v.removeEventListener('loadedmetadata', onSize);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('durationchange', onLength);
      video.current = null;
      releaseReelVideo(post.id);
    };
  }, [near, url, poster, post.id]);

  useLayoutEffect(() => {
    const v = video.current;
    if (!v) return;
    v.className = cn('size-full', wide ? 'object-contain' : 'object-cover');
    v.setAttribute('aria-label', label);
    if (active) v.preload = 'auto';
  }, [near, url, wide, label, active]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (!active) {
      v.pause();
      if (v.currentTime > 0) v.currentTime = 0;
      return;
    }
    if (paused || held) {
      v.pause();
      return;
    }
    v.muted = quiet;
    let live = true;
    const start = (tries: number) => {
      v.play().catch((e: unknown) => {
        if (!live || !(e instanceof DOMException)) return;
        // Cut short while still on screen (a load or a fast swipe back): once more, soon.
        if (e.name === 'AbortError') {
          if (tries > 0)
            window.setTimeout(() => {
              if (live && v.paused) start(tries - 1);
            }, 150);
          return;
        }
        // Sound refused (no touch yet on some phones): this reel plays silent, 🔇 shows it;
        // the next one tries with sound again. Any other failure leaves the sound alone.
        if (e.name !== 'NotAllowedError' || v.muted) return;
        v.muted = true;
        onSilenced(post.id);
      });
    };
    start(2);
    return () => {
      live = false;
    };
  }, [active, paused, held, quiet, onSilenced, post.id, url]);

  // Each time it comes on screen counts a view (not for my own).
  useEffect(() => {
    if (active && !post.mine) countView(post.id);
  }, [active, post.id, post.mine]);

  useEffect(() => {
    if (!controls || paused) return;
    const id = window.setTimeout(() => {
      setControls(0);
    }, CONTROLS_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [controls, paused]);

  useEffect(
    () => () => {
      if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
    },
    [],
  );

  if (!reel) return null;

  const r = reactionOf(post.my_reaction);
  const name = post.author.name;
  const shareable = post.visibility === 'public';

  const onTap = (e: MouseEvent<HTMLButtonElement>) => {
    const now = e.timeStamp;
    const box = e.currentTarget.getBoundingClientRect();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      if (tapTimer.current !== null) window.clearTimeout(tapTimer.current);
      tapTimer.current = null;
      const id = now;
      setHearts((h) => [...h, { id, x: e.clientX - box.left, y: e.clientY - box.top }]);
      window.setTimeout(() => {
        setHearts((h) => h.filter((x) => x.id !== id));
      }, 900);
      if (!post.my_reaction) react('love');
      return;
    }
    lastTap.current = now;
    tapTimer.current = window.setTimeout(() => {
      tapTimer.current = null;
      setControls((n) => (n ? 0 : 1));
    }, DOUBLE_TAP_MS);
  };
  const seek = (to: number) => {
    const v = video.current;
    if (!v) return;
    // Just before the end: at the end it would start over.
    const end = length > 0 ? Math.max(0, length - 0.3) : Number.MAX_SAFE_INTEGER;
    v.currentTime = Math.min(end, Math.max(0, to));
    setAt(v.currentTime);
    setControls((n) => n && n + 1);
  };

  const fit = wide ? 'object-contain' : 'object-cover';
  return (
    <section
      aria-label={t('khawater.reel.of', { name })}
      className="relative h-dvh w-full snap-start snap-always overflow-hidden bg-black"
    >
      {near ? (
        <div ref={host} className="absolute inset-0" />
      ) : reel.poster ? (
        <img
          src={reel.poster}
          alt=""
          className={cn('absolute inset-0 size-full', fit)}
          loading="lazy"
        />
      ) : null}

      <button
        type="button"
        aria-label={t('khawater.reel.controls')}
        aria-expanded={controls > 0 || paused}
        onClick={onTap}
        className="absolute inset-0 [-webkit-tap-highlight-color:transparent]"
      />

      {hearts.map((h) => (
        <span
          key={h.id}
          aria-hidden
          className="fw-heart pointer-events-none absolute text-[88px] leading-none"
          style={{ left: h.x - 44, top: h.y - 44 }}
        >
          ❤️
        </span>
      ))}

      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/45 to-transparent"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[45%] bg-gradient-to-t from-black/80 via-black/30 to-transparent"
      />

      {/*
        At the bottom, on the right: the actions in a column, and under them who, when and
        the words, right at the edge like the Arabic big apps (one stack: they never overlap).
        The space beside them is not theirs: a tap there reaches the video.
      */}
      <div className="absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+42px)] pointer-events-none flex flex-col gap-4 pe-4 ps-3">
        <div className="pointer-events-auto flex flex-col items-center gap-4 self-start -ms-1">
          <RailButton
            label={t('khawater.reel.love')}
            pressed={Boolean(r)}
            count={post.reactors_count}
            onClick={() => {
              react(post.my_reaction ? null : 'love');
            }}
          >
            {r && r.key !== 'love' ? (
              <span className="fw-press fs-30 leading-none">{r.emoji}</span>
            ) : (
              <HeartIcon on={Boolean(r)} />
            )}
          </RailButton>
          <RailButton label={t('khawater.comment')} count={post.comments} onClick={onComments}>
            <CommentIcon />
          </RailButton>
          {shareable ? (
            <RailButton label={t('khawater.shareButton')} onClick={() => void share(post)}>
              <ShareIcon />
            </RailButton>
          ) : null}
          <PostMenu post={post} tone="dark" />
        </div>

        <div className="flex flex-col gap-2 *:pointer-events-auto">
          <div className="flex items-center gap-2.5">
            <Link
              to={post.mine ? '/khawater' : `/u/${post.author.id}`}
              onClick={onLeave}
              className="flex min-w-0 items-center gap-2.5"
            >
              <span className="shrink-0 rounded-full ring-2 ring-white/90">
                <MemberFace card={post.author} size={38} />
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate fs-15 font-extrabold drop-shadow">{name}</span>
                <time dateTime={post.created_at} className="block text-xs text-white/80">
                  {relativeTime(post.created_at)}
                </time>
              </span>
            </Link>
            {!post.mine && !post.author.following ? (
              <FollowButton member={post.author} small />
            ) : null}
          </div>
          {post.body ? (
            <button
              type="button"
              dir="auto"
              aria-expanded={open}
              onClick={() => {
                setOpen((v) => !v);
              }}
              className={cn(
                'text-start fs-14.5 leading-6 font-semibold drop-shadow [overflow-wrap:anywhere]',
                open ? 'max-h-[40dvh] overflow-y-auto' : 'line-clamp-2',
              )}
            >
              {post.body}
            </button>
          ) : null}
        </div>
      </div>

      {controls > 0 || paused ? (
        <ReelButtons
          paused={paused}
          onPause={() => {
            setPaused((p) => !p);
            setControls((n) => n + 1);
          }}
          onSkip={(s) => {
            seek((video.current?.currentTime ?? 0) + s);
          }}
        />
      ) : null}
      <ReelBar at={at} length={length} onSeek={seek} />
    </section>
  );
}

function RailButton({
  label,
  count,
  pressed,
  onClick,
  children,
}: {
  label: string;
  count?: number;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={count ? `${label} (${String(count)})` : label}
      {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}
      onClick={onClick}
      className="flex flex-col items-center gap-0.5 text-white [-webkit-tap-highlight-color:transparent] active:scale-90 transition-transform"
    >
      <span className="grid size-11 place-items-center drop-shadow-[0_1px_4px_rgb(0_0_0/0.55)]">
        {children}
      </span>
      {count ? (
        <span aria-hidden className="fs-12.5 font-bold tabular-nums drop-shadow">
          {formatCompact(count)}
        </span>
      ) : null}
    </button>
  );
}

function HeartIcon({ on }: { on: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="31"
      height="31"
      fill={on ? '#ff2d55' : 'none'}
      stroke={on ? '#ff2d55' : 'currentColor'}
      strokeWidth="2"
      strokeLinejoin="round"
      className={on ? 'fw-press' : undefined}
    >
      <path d="M12 20.3s-7.6-4.6-9.2-9.5C1.6 7.2 3.8 4 7.2 4c2 0 3.5 1.1 4.8 2.8C13.3 5.1 14.8 4 16.8 4c3.4 0 5.6 3.2 4.4 6.8-1.6 4.9-9.2 9.5-9.2 9.5Z" />
    </svg>
  );
}

function CommentIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="30"
      height="30"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      className="ltr:-scale-x-100"
    >
      <path d="M20.5 11.6a8.4 8.4 0 0 1-12.4 7.4L3.5 20.5l1.5-4.4a8.4 8.4 0 1 1 15.5-4.5Z" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="29"
      height="29"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      className="ltr:-scale-x-100"
    >
      <path d="M10 5.5 3.5 12l6.5 6.5v-4.1c4.6 0 7.8 1.3 10.5 4.6-.8-5.4-4-9.9-10.5-10.9V5.5Z" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
      {on ? (
        <>
          <path d="M15.5 9a4 4 0 0 1 0 6" />
          <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
        </>
      ) : (
        <path d="m16 9.5 5 5m0-5-5 5" />
      )}
    </svg>
  );
}
