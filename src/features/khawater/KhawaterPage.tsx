import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { FeedScope } from '@/api/posts';
import { Button } from '@/components/ui/Button';
import { firstName } from '@/lib/format';
import { useSession } from '@/state/session';
import { HomeNoticeCard } from '@/features/notifications/HomeNoticeCard';
import { PhotoRefreshCard } from '@/features/profile/PhotoRefreshCard';
import { FlipCard } from './FlipCard';
import { HomeButtons } from './HomeButtons';
import { HomeIcon } from './homeBits';
import { useComposer } from './composerState';
import { MoreOnScroll } from './MoreOnScroll';
import { PostCard } from './PostCard';
import { useFeed, useFeedHead, usePinnedPosts } from './queries';
import { retryBlockedRadio, startRadio } from './radio/player';
import { RadioPanel } from './radio/RadioPanel';
import { ReelsListContext, type ReelsList } from './reelsList';
import { LivePosts } from '@/features/live/LivePosts';
import { StoriesRow } from './stories/StoriesRow';

/**
 * «الرئيسية»: who is here, the three buttons, «حالات», then every member's public posts, newest
 * first, in the colours of the broadcast. `?show=mine`: my posts; `?show=radio`: «إذاعاتي».
 */
export function KhawaterPage() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const show = useComposer((s) => s.show);
  const picker = useRef<HTMLInputElement>(null);
  const [params] = useSearchParams();
  const view = params.get('show');
  const radio = view === 'radio';
  const scope: FeedScope = view === 'mine' ? 'mine' : 'all';
  const signedIn = Boolean(account);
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
    <div className="fw-home min-h-dvh bg-canvas pb-24 text-ink">
      <h2 className="sr-only">{t('khawater.title')}</h2>
      <div className="bg-surface">
        <div className="rounded-b-[50%_44px] bg-gradient-to-b from-stage via-[#0a4035] to-[#0f5a4b] pt-3 text-white">
          <FlipCard />
          <HomeButtons radioOpen={radio} />
        </div>
      </div>

      {radio ? (
        <RadioPanel />
      ) : scope === 'mine' ? (
        <div className="flex items-center justify-between gap-3 border-y border-line bg-surface px-4 py-3">
          <h3 className="text-lg font-extrabold">{t('khawater.myPosts')}</h3>
          <Link
            to="/khawater"
            className="inline-flex h-10 items-center rounded-pill bg-chip px-4 text-sm font-bold hover:bg-chip-hover"
          >
            {t('khawater.home.everyone')}
          </Link>
        </div>
      ) : (
        <>
          <div className="divide-y divide-line bg-surface">
            <HomeNoticeCard />
            <PhotoRefreshCard />
          </div>
          <StoriesRow />
        </>
      )}
      {radio ? null : (
        <section className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3">
          <button
            type="button"
            onClick={() => {
              show();
            }}
            className="h-11 min-w-0 flex-1 truncate rounded-pill bg-chip px-4 text-start text-[15px] text-sub hover:bg-chip-hover"
          >
            {t('khawater.placeholder', { name: firstName(account.name) })}
          </button>
          <button
            type="button"
            aria-label={t('khawater.home.photo')}
            onClick={() => picker.current?.click()}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-chip text-air hover:bg-chip-hover"
          >
            <HomeIcon name="photo" />
          </button>
          <input
            ref={picker}
            type="file"
            accept="image/*"
            tabIndex={-1}
            aria-hidden
            className="hidden"
            onChange={(e) => {
              const photo = e.target.files?.[0];
              e.target.value = '';
              if (photo) show({ photo });
            }}
          />
        </section>
      )}
      {!radio && scope === 'all' ? <LivePosts /> : null}

      {!radio && fresh ? (
        <div className="sticky top-[calc(env(safe-area-inset-top)+var(--spacing-tap)+4px)] z-20 flex justify-center">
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
