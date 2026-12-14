import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FeedScope } from '@/api/posts';
import { Button } from '@/components/ui/Button';
import { cn } from '@/components/ui/cn';
import { MemberFace } from '@/features/follows/MemberFace';
import { firstName, formatCount } from '@/lib/format';
import { useSession } from '@/state/session';
import { useComposer } from './composerState';
import { MoreOnScroll } from './MoreOnScroll';
import { PostCard } from './PostCard';
import { useDailyQuestion, useFeed, useFeedHead } from './queries';
import { retryBlockedRadio, startRadio, useRadio } from './radio/player';
import { RadioPanel } from './radio/RadioPanel';

const TABS: (FeedScope | 'radio')[] = ['all', 'following', 'radio'];
const TAB_ICON: Record<FeedScope | 'radio', string> = {
  all: '🔥',
  following: '👥',
  mine: '📝',
  radio: '📻',
};

function Question() {
  const { t } = useTranslation();
  const q = useDailyQuestion();
  const show = useComposer((s) => s.show);
  const d = q.data;
  if (!d) return null;
  return (
    <section className="relative mt-2 overflow-hidden border-y border-line bg-gradient-to-l from-[#fff3cc] to-[#ffe08a] px-4 py-3.5 text-[#3a2a00]">
      <span
        aria-hidden
        className="pointer-events-none absolute -top-3 end-2 text-[64px] opacity-15"
      >
        💡
      </span>
      <p className="text-xs font-extrabold text-[#6b4a00]">{t('khawater.question.label')}</p>
      <h3 className="mt-0.5 text-base font-extrabold">{d.body}</h3>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-bold text-[#6b4a00]">
          {d.faces.length ? (
            <span className="flex ps-2">
              {d.faces.map((f) => (
                <span key={f.id} className="-ms-2 rounded-full border-2 border-[#fff3cc]">
                  <MemberFace card={f} size={26} />
                </span>
              ))}
            </span>
          ) : null}
          {d.answers > 0 ? t('khawater.question.answers', { n: formatCount(d.answers) }) : null}
        </span>
        <button
          type="button"
          onClick={() => {
            show({ question: { id: d.id, body: d.body } });
          }}
          className="h-9 shrink-0 rounded-pill bg-[#3a2a00] px-4 text-sm font-extrabold text-white"
        >
          {d.answered ? t('khawater.question.answered') : `${t('khawater.question.answer')} ‹`}
        </button>
      </div>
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
  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  const newest = head.data?.items[0]?.id;
  const fresh =
    scope === 'all' && newest && items.length > 0 && !items.some((x) => x.id === newest);

  if (!account)
    return (
      <section className="flex flex-col items-center gap-3 ps-4 pe-4 py-10 text-center">
        <h2 className="text-xl font-bold">{t('khawater.title')}</h2>
        <Button variant="primary" onClick={() => openAuth()}>
          {t('app.signIn')}
        </Button>
      </section>
    );

  const today = new Date().toLocaleDateString('ar-EG-u-nu-latn', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="min-h-dvh bg-canvas pb-24">
      <section className="border-b border-line bg-surface px-4 pt-4 pb-3">
        <h2 className="text-[22px] font-extrabold">{t('khawater.title')}</h2>
        <p className="text-sm text-sub">
          {today}
          {feed.data
            ? ` · ${t('khawater.todayCount', { n: formatCount(feed.data.pages[0]?.today ?? 0) })}`
            : ''}
        </p>
        <div className="mt-3 flex items-center gap-3">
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
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-[13px] font-extrabold">
          <button
            type="button"
            onClick={() => {
              show({ start: 'colour' });
            }}
            className="h-10 rounded-chip bg-[#ede7ff] text-[#5b2fd6]"
          >
            {t('khawater.quickColour')}
          </button>
          <button
            type="button"
            onClick={() => {
              show({ start: 'mood' });
            }}
            className="h-10 rounded-chip bg-gold-soft text-gold-ink"
          >
            {t('khawater.quickMood')}
          </button>
          <label className="grid h-10 cursor-pointer place-items-center rounded-chip bg-[#e3f2fd] text-[#0d47a1] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#0d47a1]">
            {t('khawater.quickPhoto')}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) show({ photo: file });
              }}
            />
          </label>
        </div>
      </section>

      <Question />

      <div
        role="toolbar"
        aria-label={t('khawater.scopesLabel')}
        // Stays under the header while the posts scroll beneath it.
        className="sticky top-[calc(env(safe-area-inset-top)+100px)] z-20 mt-2 flex gap-1.5 overflow-x-auto border-y border-line bg-surface px-2 py-2.5 [scrollbar-width:none]"
      >
        {/* «خواطري» shows here only while open (from my photo). */}
        {(!radio && scope === 'mine' ? [...TABS, 'mine' as const] : TABS).map((k) => {
          const on = k === 'radio' ? radio : !radio && scope === k;
          const label = t(k === 'radio' ? 'khawater.radio.tab' : `khawater.scopes.${k}`);
          if (k === 'radio')
            return (
              <div
                key={k}
                className={cn(
                  'flex h-9 flex-none items-center rounded-pill',
                  on ? 'bg-ink text-on-ink' : 'bg-chip text-ink',
                )}
              >
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${TAB_ICON[k]} ${label}`}
                  onClick={() => {
                    setRadio(true);
                  }}
                  className="flex h-full flex-auto items-center justify-center gap-1 rounded-pill ps-2.5 pe-1 text-[13.5px] font-extrabold whitespace-nowrap"
                >
                  <span aria-hidden className="max-[389px]:hidden">
                    {TAB_ICON[k]}
                  </span>
                  {label}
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
                    !radioOn ? 'opacity-70' : on ? 'text-gold' : 'text-gold-ink',
                    on ? 'hover:bg-white/15' : 'hover:bg-chip-hover',
                  )}
                >
                  <SpeakerIcon on={radioOn} />
                </button>
              </div>
            );
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              aria-label={`${TAB_ICON[k]} ${label}`}
              onClick={() => {
                setScope(k);
                setRadio(false);
              }}
              className={cn(
                'flex h-9 flex-auto shrink-0 items-center justify-center gap-1 rounded-pill px-2.5 text-[13.5px] font-extrabold whitespace-nowrap',
                on ? 'bg-ink text-on-ink' : 'bg-chip text-ink hover:bg-chip-hover',
              )}
            >
              {/* Small phones: words only, so all four fit. */}
              <span aria-hidden className="max-[389px]:hidden">
                {TAB_ICON[k]}
              </span>
              {label}
            </button>
          );
        })}
      </div>

      {radio ? <RadioPanel /> : null}

      {!radio && fresh ? (
        <div className="sticky top-[calc(env(safe-area-inset-top)+158px)] z-20 flex justify-center">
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
      ) : items.length === 0 ? (
        <p className="bg-surface px-4 py-10 text-center text-sm text-sub">
          {t(`khawater.empty.${scope}`)}
        </p>
      ) : (
        <div className="flex flex-col gap-2 pt-2">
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
      )}

      <button
        type="button"
        aria-label={t('khawater.write')}
        onClick={() => {
          show();
        }}
        className="fixed end-4 bottom-[calc(env(safe-area-inset-bottom)+20px)] z-30 grid size-14 place-items-center rounded-[18px] bg-gradient-to-br from-[#00a884] to-[#005c4b] text-2xl text-white shadow-[0_8px_20px_rgb(0_128_105/0.4)]"
      >
        <span aria-hidden>✎</span>
      </button>
    </div>
  );
}
