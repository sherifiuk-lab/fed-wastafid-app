import * as Dialog from '@radix-ui/react-dialog';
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
          onPointerDown={() => {
            setHold(true);
          }}
          onPointerUp={() => {
            setHold(false);
          }}
          onPointerCancel={() => {
            setHold(false);
          }}
          className="fixed inset-0 z-50 mx-auto flex max-w-lg flex-col bg-black pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white outline-none select-none"
        >
          <Dialog.Title className="sr-only">
            {card.mine ? name : t('khawater.stories.of', { name })}
          </Dialog.Title>

          <div className="absolute inset-x-0 top-[env(safe-area-inset-top)] z-10 flex flex-col gap-2 bg-gradient-to-b from-black/60 to-transparent px-2 pt-2 pb-6">
            <div className="flex gap-1" aria-hidden>
              {card.items.map((x, i) => (
                <span
                  key={x.id}
                  className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35"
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
            <div className="flex items-center gap-2">
              <MemberFace card={card.author} size={36} />
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-extrabold">{name}</p>
                <p className="text-xs text-white/75">
                  <time dateTime={item.created_at}>{relativeTime(item.created_at)}</time>
                  {item.pinned ? ` · 📌 ${t('khawater.stories.pinned')}` : null}
                </p>
              </div>
              {item.type === 'video' ? (
                <button
                  type="button"
                  aria-label={muted ? t('khawater.stories.unmute') : t('khawater.stories.mute')}
                  onClick={() => {
                    setMuted((m) => !m);
                  }}
                  className="grid size-10 place-items-center rounded-full text-lg hover:bg-white/15"
                >
                  <span aria-hidden>{muted ? '🔇' : '🔊'}</span>
                </button>
              ) : null}
              <Dialog.Close
                aria-label={t('common.close')}
                className="grid size-10 place-items-center rounded-full text-2xl hover:bg-white/15"
              >
                <span aria-hidden>×</span>
              </Dialog.Close>
            </div>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center">
            {item.type === 'image' ? (
              <img
                key={item.id}
                src={item.url}
                alt={item.caption || t('khawater.stories.of', { name })}
                className="max-h-full w-full object-contain"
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
                aria-label={item.caption || t('khawater.stories.of', { name })}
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
                className="max-h-full w-full object-contain"
              />
            )}
            <button
              type="button"
              aria-label={t('khawater.stories.prev')}
              onClick={prev}
              className="absolute inset-y-0 start-0 w-1/3"
            />
            <button
              type="button"
              aria-label={t('khawater.stories.next')}
              onClick={next}
              className="absolute inset-y-0 end-0 w-2/3"
            />
          </div>

          <div className="z-10 flex flex-col gap-2 bg-gradient-to-t from-black/70 to-transparent px-4 pt-6 pb-4">
            {item.caption ? (
              <p className="text-center text-[15px] leading-6 font-bold [overflow-wrap:anywhere]">
                {item.caption}
              </p>
            ) : null}
            {fromPost ? null : (
              <div className="flex items-center justify-between gap-2">
                {card.mine ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet('viewers');
                      }}
                      className="h-10 rounded-pill bg-white/15 px-4 text-sm font-extrabold hover:bg-white/25"
                    >
                      {t('khawater.stories.views', { n: formatCount(item.views ?? 0) })}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSheet('delete');
                      }}
                      className="h-10 rounded-pill bg-white/15 px-4 text-sm font-extrabold hover:bg-white/25"
                    >
                      🗑️ {t('khawater.stories.delete')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSheet('report');
                    }}
                    className="ms-auto h-10 rounded-pill bg-white/15 px-4 text-sm font-extrabold hover:bg-white/25"
                  >
                    ⚑ {t('khawater.stories.report')}
                  </button>
                )}
              </div>
            )}
          </div>

          <Sheet
            open={sheet === 'viewers'}
            onOpenChange={(o) => {
              if (!o) setSheet(null);
            }}
            title={t('khawater.stories.viewersTitle')}
          >
            {sheet === 'viewers' ? <Viewers id={item.id} /> : null}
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
