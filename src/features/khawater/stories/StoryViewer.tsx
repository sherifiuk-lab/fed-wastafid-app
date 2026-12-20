import * as Dialog from '@radix-ui/react-dialog';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  deleteStory,
  getStoryViewers,
  markStorySeen,
  reportStory,
  type StoryCard,
} from '@/api/stories';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { MemberFace } from '@/features/follows/MemberFace';
import { relativeTime } from '@/features/notifications/relativeTime';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { REPORT_REASONS } from '../options';
import { useRadio } from '../radio/player';
import { STORY_IMAGE_MS, STORY_VIDEO_MAX_MS } from './media';
import { dropLocally, firstUnseen, markSeenLocally, storyKeys } from './queries';
import { nextPos, prevPos, type StoryPos } from './nav';

const TICK_MS = 50;

/**
 * One member's stories on a black screen, then the next member's. Bars on top fill up;
 * tap the left side for the next one and the right side to go back (right-to-left), hold to
 * pause. Mine: who saw it, delete. Someone else's: report.
 */
export function StoryViewer({
  cards: initial,
  start,
  onClose,
  fromPost = false,
}: {
  cards: StoryCard[];
  start: StoryPos;
  onClose: () => void;
  /** Opened from a reel post: the post has its own ⋯ menu, so no actions here. */
  fromPost?: boolean;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const qc = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const radioOn = useRadio((s) => s.status === 'playing' || s.status === 'loading');
  // A copy: the row may refresh while this is open, and its order must not move under the finger.
  const [cards] = useState(initial);
  const [pos, setPos] = useState(start);
  const [progress, setProgress] = useState(0);
  const [hold, setHold] = useState(false);
  const [sheet, setSheet] = useState<'viewers' | 'report' | 'delete' | null>(null);
  const [muted, setMuted] = useState(radioOn);
  const [busy, setBusy] = useState(false);
  const elapsed = useRef(0);
  // Width ÷ height of each story once it loads: tall ones fill the screen.
  const [shape, setShape] = useState<Record<string, number>>({});
  const seeShape = (id: string, r: number) => {
    setShape((m) => (m[id] === r ? m : { ...m, [id]: r }));
  };
  // A finger that slid up or down is not a tap.
  const swipe = useRef({ y: 0, moved: false, on: false });
  const video = useRef<HTMLVideoElement>(null);

  const card = cards[pos.card];
  const item = card?.items[pos.item];
  const paused = hold || sheet !== null;

  // Every move starts the new story's bar from zero.
  const go = useCallback((to: StoryPos) => {
    elapsed.current = 0;
    setProgress(0);
    setPos(to);
  }, []);
  const next = useCallback(() => {
    const to = nextPos(cards, pos, firstUnseen);
    if (to) go(to);
    else onClose();
  }, [cards, pos, go, onClose]);
  const prev = useCallback(() => {
    const to = prevPos(pos);
    go(to ?? pos);
    if (!to && video.current) video.current.currentTime = 0;
  }, [pos, go]);

  // «شافها» (the copy above keeps its own flags: only this member's cards change).
  const itemId = item?.id;
  useEffect(() => {
    if (!itemId || !card || card.mine) return;
    if (card.items.find((i) => i.id === itemId)?.seen) return;
    markSeenLocally(qc, phone, itemId);
    markStorySeen(phone, itemId).catch(() => undefined);
  }, [itemId, card, qc, phone]);

  // Photos: 5 seconds each.
  const isImage = item?.type === 'image';
  useEffect(() => {
    if (!isImage || paused) return;
    const id = window.setInterval(() => {
      elapsed.current += TICK_MS;
      const f = elapsed.current / STORY_IMAGE_MS;
      if (f >= 1) next();
      else setProgress(f);
    }, TICK_MS);
    return () => {
      window.clearInterval(id);
    };
  }, [isImage, paused, next, itemId]);

  // Videos follow their own clock; hold and the sheets pause them.
  useEffect(() => {
    const v = video.current;
    if (!v || isImage) return;
    if (paused) {
      v.pause();
      return;
    }
    v.play().catch(() => {
      // Sound before a touch is refused on some browsers: try again without it.
      setMuted(true);
      v.muted = true;
      void v.play().catch(() => undefined);
    });
  }, [paused, isImage, itemId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheet) return;
      if (e.key === 'ArrowLeft') next();
      if (e.key === 'ArrowRight') prev();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [next, prev, sheet]);

  if (!card || !item) return null;

  const remove = async (fn: () => Promise<void>, done: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      dropLocally(qc, phone, item.id);
      toast(done);
      onClose();
    } catch (e) {
      toastError(errorText(e));
      setBusy(false);
    }
  };

  const name = card.mine ? t('khawater.stories.mine') : card.author.name;
  const label = item.caption || t('khawater.stories.of', { name });
  // Tall media fills the screen edge to edge (like WhatsApp); a wide one shows whole, with a
  // blurred copy of itself above and below instead of black.
  const wide = (shape[item.id] ?? 0) > 0.75;
  const backdrop = item.type === 'image' ? item.url : item.poster;
  const fit = wide ? 'object-contain' : 'object-cover';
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
          onPointerDown={(e) => {
            // Sheets and menus are portalled but still bubble here: only the story itself counts.
            const on = e.currentTarget.contains(e.target as Node);
            swipe.current = { y: e.clientY, moved: false, on };
            setHold(true);
          }}
          onPointerUp={(e) => {
            setHold(false);
            if (!swipe.current.on) return;
            const dy = e.clientY - swipe.current.y;
            // Down closes; up on my own story shows who saw it.
            if (dy > 90) {
              swipe.current.moved = true;
              onClose();
            } else if (dy < -70 && card.mine && !fromPost) {
              swipe.current.moved = true;
              setSheet('viewers');
            }
          }}
          onPointerCancel={() => {
            setHold(false);
          }}
          className="fixed inset-0 z-50 mx-auto max-w-lg overflow-hidden bg-black text-white outline-none select-none"
        >
          <Dialog.Title className="sr-only">
            {card.mine ? name : t('khawater.stories.of', { name })}
          </Dialog.Title>

          {wide && backdrop ? (
            <img
              aria-hidden
              alt=""
              src={backdrop}
              className="absolute inset-0 size-full scale-125 object-cover blur-2xl brightness-50"
            />
          ) : null}
          {item.type === 'image' ? (
            <img
              key={item.id}
              src={item.url}
              alt={label}
              onLoad={(e) => {
                const i = e.currentTarget;
                if (i.naturalHeight > 0) seeShape(item.id, i.naturalWidth / i.naturalHeight);
              }}
              className={cn('absolute inset-0 size-full', fit)}
            />
          ) : (
            <video
              key={item.id}
              ref={video}
              src={item.url}
              poster={item.poster || undefined}
              playsInline
              autoPlay
              muted={muted}
              aria-label={label}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoHeight > 0) seeShape(item.id, v.videoWidth / v.videoHeight);
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                const total = Math.min(
                  Number.isFinite(v.duration) && v.duration > 0
                    ? v.duration * 1000
                    : STORY_VIDEO_MAX_MS,
                  STORY_VIDEO_MAX_MS,
                );
                const f = (v.currentTime * 1000) / total;
                if (f >= 1) next();
                else setProgress(f);
              }}
              onEnded={next}
              className={cn('absolute inset-0 size-full', fit)}
            />
          )}
          <button
            type="button"
            aria-label={t('khawater.stories.prev')}
            onClick={() => {
              if (!swipe.current.moved) prev();
            }}
            className="absolute inset-y-0 start-0 w-1/3"
          />
          <button
            type="button"
            aria-label={t('khawater.stories.next')}
            onClick={() => {
              if (!swipe.current.moved) next();
            }}
            className="absolute inset-y-0 end-0 w-2/3"
          />

          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2.5 bg-gradient-to-b from-black/65 via-black/25 to-transparent px-2.5 pt-[calc(env(safe-area-inset-top)+8px)] pb-10">
            <div className="flex gap-1" aria-hidden>
              {card.items.map((x, i) => (
                <span
                  key={x.id}
                  className="h-[2.5px] flex-1 overflow-hidden rounded-full bg-white/35"
                >
                  <span
                    className="block h-full bg-white"
                    style={{
                      width: `${String(i < pos.item ? 100 : i === pos.item ? Math.round(progress * 100) : 0)}%`,
                    }}
                  />
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2.5">
              <MemberFace card={card.author} size={38} />
              <div className="min-w-0 flex-1 leading-tight [text-shadow:0_1px_2px_rgb(0_0_0/0.5)]">
                <p className="truncate text-[15px] font-extrabold">{name}</p>
                <p className="text-[12.5px] text-white/80">
                  <time dateTime={item.created_at}>{relativeTime(item.created_at)}</time>
                  {item.pinned ? ` · 📌 ${t('khawater.stories.pinned')}` : null}
                </p>
              </div>
              <div className="pointer-events-auto flex items-center">
                {item.type === 'video' ? (
                  <button
                    type="button"
                    aria-label={muted ? t('khawater.stories.unmute') : t('khawater.stories.mute')}
                    onClick={() => {
                      setMuted((m) => !m);
                    }}
                    className="grid size-10 place-items-center rounded-full text-xl hover:bg-white/15"
                  >
                    <span aria-hidden>{muted ? '🔇' : '🔊'}</span>
                  </button>
                ) : null}
                {fromPost ? null : (
                  <Menu.Root dir="rtl" modal={false}>
                    <Menu.Trigger
                      aria-label={t('khawater.stories.more')}
                      className="grid size-10 place-items-center rounded-full text-2xl leading-none font-bold hover:bg-white/15"
                    >
                      <span aria-hidden>⋮</span>
                    </Menu.Trigger>
                    <Menu.Portal>
                      <Menu.Content
                        align="end"
                        sideOffset={4}
                        className="fw-fade-in z-[60] min-w-52 rounded-xl bg-surface p-1.5 text-ink shadow-xl ring-1 ring-line"
                      >
                        <Menu.Item
                          className="flex min-h-tap cursor-pointer items-center gap-2 rounded-lg px-3 text-base font-semibold outline-none select-none data-[highlighted]:bg-chip"
                          onSelect={() => {
                            setSheet(card.mine ? 'delete' : 'report');
                          }}
                        >
                          {card.mine
                            ? `🗑️ ${t('khawater.stories.delete')}`
                            : `⚑ ${t('khawater.stories.reportItem')}`}
                        </Menu.Item>
                      </Menu.Content>
                    </Menu.Portal>
                  </Menu.Root>
                )}
                <Dialog.Close
                  aria-label={t('common.close')}
                  className="grid size-10 place-items-center rounded-full text-[28px] leading-none hover:bg-white/15"
                >
                  <span aria-hidden>×</span>
                </Dialog.Close>
              </div>
            </div>
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-3 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-5 pt-16 pb-[calc(env(safe-area-inset-bottom)+18px)]">
            {item.caption ? (
              <p className="text-center text-[16px] leading-[1.6] font-bold [overflow-wrap:anywhere] [text-shadow:0_1px_3px_rgb(0_0_0/0.55)]">
                {item.caption}
              </p>
            ) : null}
            {card.mine && !fromPost ? (
              <button
                type="button"
                aria-label={t('khawater.stories.views', { n: formatCount(item.views ?? 0) })}
                onClick={() => {
                  setSheet('viewers');
                }}
                className="pointer-events-auto flex flex-col items-center rounded-2xl px-5 py-1 font-extrabold hover:bg-white/10"
              >
                <span aria-hidden className="text-xs leading-none opacity-90">
                  ⌃
                </span>
                <span aria-hidden className="text-[15px] tabular-nums">
                  👁 {formatCount(item.views ?? 0)}
                </span>
              </button>
            ) : null}
          </div>

          <Sheet
            open={sheet === 'viewers'}
            onOpenChange={(o) => {
              if (!o) setSheet(null);
            }}
            title={t('khawater.stories.viewersTitle')}
          >
            {sheet === 'viewers' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSheet('delete');
                  }}
                  className="mb-3 h-10 self-start rounded-pill bg-love-soft px-4 text-sm font-extrabold text-love"
                >
                  🗑️ {t('khawater.stories.delete')}
                </button>
                <Viewers id={item.id} />
              </>
            ) : null}
          </Sheet>
          <Sheet
            open={sheet === 'report'}
            onOpenChange={(o) => {
              if (!o) setSheet(null);
            }}
            title={t('khawater.stories.reportTitle')}
          >
            <div className="flex flex-col gap-2 pb-4">
              {REPORT_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void remove(
                      () => reportStory(phone, item.id, r),
                      t('khawater.stories.reported'),
                    )
                  }
                  className="h-12 rounded-chip bg-chip px-4 text-start font-bold hover:bg-chip-hover"
                >
                  {t(`khawater.reasons.${r}`)}
                </button>
              ))}
            </div>
          </Sheet>
          <ConfirmSheet
            open={sheet === 'delete'}
            title={t('khawater.stories.deleteTitle')}
            confirmLabel={t('khawater.stories.delete')}
            danger
            busy={busy}
            onConfirm={() =>
              void remove(() => deleteStory(phone, item.id), t('khawater.stories.deleted'))
            }
            onClose={() => {
              setSheet(null);
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Viewers({ id }: { id: string }) {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone ?? '');
  const q = useQuery({
    queryKey: storyKeys.viewers(phone, id),
    queryFn: () => getStoryViewers(phone, id),
    retry: false,
  });
  if (!q.data) {
    return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  }
  if (q.data.people.length === 0) {
    return <p className="py-8 text-center text-sm text-sub">{t('khawater.stories.noViewers')}</p>;
  }
  return (
    <ul className={cn('flex flex-col gap-1 pb-4')}>
      {q.data.people.map((p) => (
        <li key={p.id} className="flex items-center gap-3 py-1.5">
          <MemberFace card={p} size={40} />
          <span className="min-w-0 flex-1 truncate font-bold">{p.name}</span>
          <time dateTime={p.seen_at} className="text-xs text-sub">
            {relativeTime(p.seen_at)}
          </time>
        </li>
      ))}
    </ul>
  );
}
