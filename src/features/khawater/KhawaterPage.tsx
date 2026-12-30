import * as Menu from '@radix-ui/react-dropdown-menu';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { FeedScope } from '@/api/posts';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { MemberFace } from '@/features/follows/MemberFace';
import { money } from '@/features/wallet/money';
import { useBudgetBoard } from '@/features/wallet/queries';
import { firstName } from '@/lib/format';
import { useSession } from '@/state/session';
import { useComposer } from './composerState';
import { MoreOnScroll } from './MoreOnScroll';
import { PostCard } from './PostCard';
import { useDailyQuestion, useFeed, useFeedHead, usePinnedPosts } from './queries';
import { retryBlockedRadio, startRadio, useRadio } from './radio/player';
import { RadioPanel } from './radio/RadioPanel';
import { ReelsListContext, type ReelsList } from './reelsList';
import { LiveStatsButton } from '@/features/live/LiveLinks';
import { LivePosts } from '@/features/live/LivePosts';
import { StoriesRow } from './stories/StoriesRow';

const TAB_ICON: Record<FeedScope | 'radio', string> = {
  all: '🔥',
  following: '👥',
  mine: '📝',
  radio: '📻',
};

/**
 * «سؤال النهارده»: the question and «جاوب» on one short row. A long question wraps to two lines
 * at most, so the card is never taller than the button and the stories above the posts keep
 * their room.
 */
function Question() {
  const { t } = useTranslation();
  const q = useDailyQuestion();
  const show = useComposer((s) => s.show);
  const d = q.data;
  if (!d) return null;
  return (
    <section
      aria-label={t('khawater.question.label')}
      className="mt-2 flex items-center gap-3 border-y border-line bg-gradient-to-l from-[#fff3cc] to-[#ffe08a] px-4 py-2 text-[#3a2a00]"
    >
      <span aria-hidden className="shrink-0 text-xl">
        💡
      </span>
      <h3 className="line-clamp-2 min-w-0 flex-1 text-[13.5px] leading-[18px] font-extrabold">
        {d.body}
      </h3>
      <button
        type="button"
        onClick={() => {
          show({ question: { id: d.id, body: d.body } });
        }}
        className="h-9 shrink-0 rounded-pill bg-[#3a2a00] px-4 text-sm font-extrabold text-white"
      >
        {d.answered ? t('khawater.question.answered') : `${t('khawater.question.answer')} ‹`}
      </button>
    </section>
  );
}

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width="19"
      height="19"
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

/** «خواطر»: every member's public posts, newest first, from edge to edge. */
export function KhawaterPage() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const show = useComposer((s) => s.show);
  const [scope, setScope] = useState<FeedScope>('all');
  const [radio, setRadio] = useState(false);
  const radioOn = useRadio((s) => s.status === 'playing' || s.status === 'loading');
  const toggleRadio = useRadio((s) => s.toggle);
  const signedIn = Boolean(account);
  // The chip shows what is left of this month's budget, once it is known.
  const budgetLeft = useBudgetBoard().data?.left;
  // «الكل ▾» names the feed picked in it.
  const feedScope = scope === 'following' ? 'following' : 'all';
  // The radio starts with «خواطر» (the app shell stops it outside). A browser that wants a touch
  // first gets it on the next touch, key or scroll.
  useEffect(() => {
    if (!signedIn) return;
    startRadio();
    const retry = (e: Event) => {
      retryBlockedRadio(e.target);
    };
    const events = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown', 'scroll', 'wheel'];
    for (const e of events) window.addEventListener(e, retry, { capture: true, passive: true });
    return () => {
      for (const e of events) window.removeEventListener(e, retry, { capture: true });
    };
  }, [signedIn]);
  const feed = useFeed({ scope });
  const head = useFeedHead(scope === 'all');
  const pinned = usePinnedPosts(scope === 'all' && !radio);
  const pins = scope === 'all' ? (pinned.data ?? []) : [];
  const pinnedIds = new Set(pins.map((p) => p.id));
  // A pinned post shows once: on top, not again further down.
  const all = feed.data?.pages.flatMap((p) => p.items) ?? [];
  const items = all.filter((p) => !pinnedIds.has(p.id));
  const newest = head.data?.items[0]?.id;
  const fresh = scope === 'all' && newest && all.length > 0 && !all.some((x) => x.id === newest);
  // A reel opened here goes on to the next reels of this list.
  const reels: ReelsList = {
    posts: [...pins, ...items],
    hasMore: feed.hasNextPage,
    more: () => {
      if (!feed.isFetchingNextPage) void feed.fetchNextPage();
    },
  };

  if (!account)
    return (
      <section className="flex flex-col items-center gap-3 ps-4 pe-4 py-10 text-center">
        <h2 className="text-xl font-bold">{t('khawater.title')}</h2>
        <Button variant="primary" onClick={() => openAuth()}>
          {t('app.signIn')}
        </Button>
      </section>
    );

  return (
    <div className="min-h-dvh bg-canvas pb-24">
      <section className="border-b border-line bg-surface px-4 py-3">
        <h2 className="sr-only">{t('khawater.title')}</h2>
        <div className="flex items-center gap-3">
          {/* My photo opens «خواطري» (all mine, «ليا أنا بس» too): no button for it in the bar. */}
          <button
            type="button"
            aria-label={t('khawater.myPosts')}
            onClick={() => {
              setScope('mine');
              setRadio(false);
            }}
            className="shrink-0 rounded-full"
          >
            <MemberFace
              card={{ id: account.phone, name: account.name, avatar: account.avatar }}
              size={42}
            />
          </button>
          <button
            type="button"
            onClick={() => {
              show();
            }}
            className="h-11 min-w-0 flex-1 truncate rounded-pill bg-chip px-4 text-start text-[15px] text-sub hover:bg-chip-hover"
          >
            {t('khawater.placeholder', { name: firstName(account.name) })}
          </button>
          <LiveStatsButton />
        </div>
      </section>

      <Question />

      <div
        role="toolbar"
        aria-label={t('khawater.scopesLabel')}
        // Stays under the header while the posts scroll beneath it.
        className="sticky top-[calc(env(safe-area-inset-top)+var(--spacing-tap))] z-20 mt-2 flex gap-1.5 overflow-x-auto border-y border-line bg-surface px-2 py-2.5 [scrollbar-width:none]"
      >
        {/* «الكل ▾»: one chip opens the two feeds, «الكل» and «اللي بتابعهم». */}
        <Menu.Root dir="rtl" modal={false}>
          <Menu.Trigger
            aria-label={`${TAB_ICON[feedScope]} ${t(`khawater.scopes.${feedScope}`)}`}
            className={cn(
              'flex h-9 flex-auto shrink-0 items-center justify-center gap-1 rounded-pill px-2.5 text-[13.5px] font-extrabold whitespace-nowrap',
              !radio && scope !== 'mine'
                ? 'bg-ink text-on-ink'
                : 'bg-chip text-ink hover:bg-chip-hover',
            )}
          >
            <span aria-hidden className="max-[389px]:hidden">
              {TAB_ICON[feedScope]}
            </span>
            {t(`khawater.scopes.${feedScope}`)}
            <span aria-hidden className="text-[10px] opacity-70">
              ▼
            </span>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content
              align="start"
              sideOffset={6}
              aria-label={t('khawater.scopesMenu')}
              className="fw-fade-in z-50 min-w-48 rounded-xl bg-surface p-1.5 text-ink shadow-lg ring-1 ring-line"
            >
              <Menu.RadioGroup
                value={radio || scope === 'mine' ? '' : scope}
                onValueChange={(v) => {
                  setScope(v === 'following' ? 'following' : 'all');
                  setRadio(false);
                }}
              >
                {(['all', 'following'] as const).map((k) => (
                  <Menu.RadioItem
                    key={k}
                    value={k}
                    className="flex min-h-tap cursor-pointer items-center gap-2 rounded-lg ps-3 pe-3 text-base font-bold outline-none select-none data-[highlighted]:bg-chip"
                  >
                    <span aria-hidden>{TAB_ICON[k]}</span>
                    <span className="flex-1">{t(`khawater.scopes.${k}`)}</span>
                    <Menu.ItemIndicator aria-hidden className="text-brand">
                      ✓
                    </Menu.ItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>

        {/* «💰 الميزانية»: where this month's money for points went, and what is left. */}
        <Link
          to="/budget"
          aria-label={`💰 ${t('budget.tab')}`}
          className="flex h-9 flex-auto shrink-0 items-center justify-center gap-1 rounded-pill bg-gradient-to-br from-[#fff3cc] to-[#ffe08a] px-2.5 text-[13.5px] font-extrabold whitespace-nowrap text-[#3a2a00] shadow-[inset_0_0_0_2px_#f2b100]"
        >
          <span aria-hidden className="max-[389px]:hidden">
            💰
          </span>
          {t('budget.tab')}
          {budgetLeft !== undefined ? (
            <span
              aria-hidden
              className="rounded-pill bg-[#008069] px-1.5 text-[11px] text-white tabular-nums max-[389px]:hidden"
            >
              {money(budgetLeft)} {t('budget.currency')}
            </span>
          ) : null}
        </Link>

        <div
          className={cn(
            'flex h-9 flex-none items-center rounded-pill',
            radio ? 'bg-ink text-on-ink' : 'bg-chip text-ink',
          )}
        >
          <button
            type="button"
            aria-pressed={radio}
            aria-label={`${TAB_ICON.radio} ${t('khawater.radio.tab')}`}
            onClick={() => {
              setRadio(true);
            }}
            className="flex h-full flex-auto items-center justify-center gap-1 rounded-pill ps-2.5 pe-1 text-[13.5px] font-extrabold whitespace-nowrap"
          >
            <span aria-hidden className="max-[389px]:hidden">
              {TAB_ICON.radio}
            </span>
            {t('khawater.radio.tab')}
            {/* On air: the green bars dance next to the speaker. */}
            {radioOn ? (
              <span aria-hidden className="fw-eq ms-0.5 flex h-3 items-end gap-[2px]">
                <span className="h-3 w-[2.5px] rounded-full bg-[#25d366]" />
                <span className="h-3 w-[2.5px] rounded-full bg-[#25d366]" />
                <span className="h-3 w-[2.5px] rounded-full bg-[#25d366]" />
              </span>
            ) : null}
          </button>
          {/* 🔊 / 🔇: sound on or off from anywhere in «خواطر». */}
          <button
            type="button"
            data-radio-control
            aria-pressed={radioOn}
            aria-label={radioOn ? t('khawater.radio.mute') : t('khawater.radio.unmute')}
            onClick={toggleRadio}
            className={cn(
              'me-1 grid size-7 shrink-0 place-items-center rounded-full',
              // Gold, apart from the green bars: bright on black, deep on grey.
              !radioOn ? 'opacity-70' : radio ? 'text-gold' : 'text-gold-ink',
              radio ? 'hover:bg-white/15' : 'hover:bg-chip-hover',
            )}
          >
            <SpeakerIcon on={radioOn} />
          </button>
        </div>

        {/* «خواطري» shows here only while open (from my photo). */}
        {!radio && scope === 'mine' ? (
          <button
            type="button"
            aria-pressed
            aria-label={`${TAB_ICON.mine} ${t('khawater.scopes.mine')}`}
            className="flex h-9 flex-auto shrink-0 items-center justify-center gap-1 rounded-pill bg-ink px-2.5 text-[13.5px] font-extrabold whitespace-nowrap text-on-ink"
          >
            <span aria-hidden className="max-[389px]:hidden">
              {TAB_ICON.mine}
            </span>
            {t('khawater.scopes.mine')}
          </button>
        ) : null}
      </div>

      {radio ? (
        <RadioPanel />
      ) : scope === 'mine' ? null : (
        <>
          <StoriesRow />
          <LivePosts />
        </>
      )}

      {!radio && fresh ? (
        <div className="sticky top-[calc(env(safe-area-inset-top)+var(--spacing-tap)+58px)] z-20 flex justify-center">
          <button
            type="button"
            onClick={() => {
              void feed.refetch();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="fw-pop mt-2 h-9 rounded-pill bg-brand px-4 text-sm font-extrabold text-white shadow-lg"
          >
            {t('khawater.newPosts')}
          </button>
        </div>
      ) : null}

      {radio ? null : feed.isPending ? (
        <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>
      ) : items.length === 0 && pins.length === 0 ? (
        <p className="bg-surface px-4 py-10 text-center text-sm text-sub">
          {t(`khawater.empty.${scope}`)}
        </p>
      ) : (
        <ReelsListContext value={reels}>
          <div className="flex flex-col gap-2 pt-2">
            {pins.map((p) => (
              <PostCard key={`pin-${p.id}`} post={p} pinned />
            ))}
            {items.map((p) => (
              <PostCard key={p.id} post={p} />
            ))}
            {feed.hasNextPage ? (
              <MoreOnScroll
                busy={feed.isFetchingNextPage}
                more={() => {
                  if (!feed.isFetchingNextPage) void feed.fetchNextPage();
                }}
              />
            ) : null}
          </div>
        </ReelsListContext>
      )}

      <button
        type="button"
        aria-label={t('khawater.write')}
        onClick={() => {
          show();
        }}
        className="fixed end-4 bottom-[calc(env(safe-area-inset-bottom)+20px)] z-30 grid size-[46px] place-items-center rounded-full bg-[#008069]/80 text-white shadow-[0_3px_10px_rgb(0_60_48/0.25)] ring-1 ring-white/50 transition ring-inset hover:bg-[#008069] focus-visible:bg-[#008069] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-95 active:bg-[#008069]"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      </button>
    </div>
  );
}
