import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cardKey, type StoryCard } from '@/api/stories';
import { cn } from '@/components/ui/cn';
import { MemberFace } from '@/features/follows/MemberFace';
import { GoLiveCard, LiveCard } from '@/features/live/LiveCards';
import { useLiveNow } from '@/features/live/useLive';
import { useSession } from '@/state/session';
import { firstUnseen, useStories } from './queries';
import { allowReelSound } from '../reelVideos';
import { setStoryPicker } from './pickStory';
import { StoryViewer } from './StoryViewer';
import { useStoryDraft } from './storyDraft';

/** Tall cards, a little more than one screen's worth, swiped sideways (like stories). */
const CARD = 'relative h-[188px] w-[106px] shrink-0 snap-start overflow-hidden rounded-2xl';

/**
 * «حالات»: right under the «الكل / اللي بتابعهم» bar. Who is live now, «أضف حالة», then one card per
 * member (mine, then the ones not seen yet, then the rest).
 */
export function StoriesRow() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const q = useStories(true);
  const live = useLiveNow().data;
  const [open, setOpen] = useState<{ card: number; item: number } | null>(null);
  const pick = useStoryDraft((s) => s.pick);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setStoryPicker(() => picker.current?.click());
    return () => {
      setStoryPicker(null);
    };
  }, []);
  if (!account) return null;
  const cards = q.data ?? [];
  return (
    <section aria-label={t('khawater.stories.label')} className="border-b border-line bg-surface">
      <ul className="flex snap-x gap-2 overflow-x-auto px-3 py-2.5 [scrollbar-width:none]">
        {live?.streams.map((s) => (
          <li key={s.id} className="shrink-0">
            <LiveCard stream={s} className={CARD} />
          </li>
        ))}
        <li className="shrink-0">
          <button
            type="button"
            onClick={() => picker.current?.click()}
            className={cn(CARD, 'flex flex-col bg-chip text-start hover:bg-chip-hover')}
          >
            <span className="grid flex-1 place-items-center overflow-hidden bg-line/40">
              <MemberFace
                card={{ id: account.phone, name: account.name, avatar: account.avatar }}
                size={64}
              />
            </span>
            <span className="relative flex h-14 flex-col items-center justify-end pb-2 fs-12.5 font-extrabold">
              <span
                aria-hidden
                className="absolute -top-4 grid size-8 place-items-center rounded-full border-[3px] border-surface bg-brand text-lg leading-none text-white"
              >
                +
              </span>
              {t('khawater.stories.add')}
            </span>
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/*,video/*"
            className="hidden"
            data-testid="story-file"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              e.target.value = '';
              if (f) pick(f);
            }}
          />
        </li>
        {live?.can_host ? (
          <li className="shrink-0">
            <GoLiveCard className={CARD} />
          </li>
        ) : null}
        {cards.map((c, i) => (
          <li key={cardKey(c)} className="shrink-0">
            <Thumb
              card={c}
              onOpen={() => {
                // Their videos may play with sound from here on.
                allowReelSound();
                setOpen({ card: i, item: firstUnseen(c) });
              }}
            />
          </li>
        ))}
      </ul>
      {open ? (
        <StoryViewer
          cards={cards}
          start={open}
          onClose={() => {
            setOpen(null);
          }}
        />
      ) : null}
    </section>
  );
}

function Thumb({ card, onOpen }: { card: StoryCard; onOpen: () => void }) {
  const { t } = useTranslation();
  const item = card.items[firstUnseen(card)] ?? card.items[0];
  if (!item) return null;
  const name = card.mine ? t('khawater.stories.mine') : card.author.name;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={
        card.pinned
          ? t('khawater.stories.openPinned', { name: card.author.name })
          : card.mine
            ? t('khawater.stories.openMine', { n: card.items.length })
            : t(card.all_seen ? 'khawater.stories.openSeen' : 'khawater.stories.open', {
                name,
                n: card.items.length,
              })
      }
      className={cn(
        CARD,
        'block bg-[radial-gradient(circle_at_50%_40%,var(--color-photo-a),var(--color-photo-b)_75%)]',
      )}
    >
      {item.type === 'image' ? (
        <img src={item.url} alt="" loading="lazy" className="size-full object-cover" />
      ) : item.poster ? (
        <img src={item.poster} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <video
          src={`${item.url}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          className="pointer-events-none size-full object-cover"
        />
      )}
      <span className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/70" />
      <span
        className={cn(
          'absolute start-2 top-2 rounded-full p-[2px]',
          card.all_seen ? 'bg-white/60' : 'bg-gradient-to-br from-ring-a to-ring-b',
        )}
      >
        <span className="block rounded-full border-2 border-photo-b">
          <MemberFace card={card.author} size={32} />
        </span>
      </span>
      {card.pinned ? (
        <span
          aria-hidden
          className="absolute end-1.5 top-1.5 rounded-pill bg-gold px-1.5 py-0.5 fs-11 font-extrabold text-[#3a2a00]"
        >
          📌
        </span>
      ) : item.type === 'video' ? (
        <span aria-hidden className="absolute end-2 top-2.5 text-xs text-white drop-shadow">
          ▶
        </span>
      ) : null}
      <span className="absolute inset-x-2 bottom-2 line-clamp-2 text-start fs-12.5 leading-4 font-extrabold text-white drop-shadow">
        {name}
      </span>
    </button>
  );
}
