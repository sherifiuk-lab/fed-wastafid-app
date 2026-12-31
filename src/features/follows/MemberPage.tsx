import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useParams } from 'react-router';
import type { FollowListKind, ProfileCard } from '@/api/follows';
import { Button } from '@/components/ui/Button';
import { PhotoViewer } from '@/components/ui/PhotoViewer';
import { useErrorText } from '@/features/account/useErrorText';
import { CakeMark } from '@/features/birthday/CakeMark';
import { MoreOnScroll } from '@/features/khawater/MoreOnScroll';
import { PostCard } from '@/features/khawater/PostCard';
import { useFeed } from '@/features/khawater/queries';
import { formatCount } from '@/lib/format';
import { cn } from '@/components/ui/cn';
import { useSession } from '@/state/session';
import { FollowBadge, FollowButton } from './FollowButton';
import { useActionableFirst } from './actionableFirst';
import { FollowListSheet } from './FollowListSheet';
import { MemberFace, MemberLink } from './MemberFace';
import { useIsOnline } from './online';
import { MemberBadge } from './MemberBadge';
import { useBack } from '@/features/shell/scrollMemory';
import { rememberFollow } from './onboarding';
import { ProfileCard as PublicProfile } from './ProfileCard';
import { useMemberPhoto, useMemberProfile } from './queries';
import { useQuery } from '@tanstack/react-query';
import { getPublicCard } from '@/api/follows';
import { ReelsListContext, type ReelsList } from '@/features/khawater/reelsList';

/** A shared profile opened before signing in: the card, then «سجّل وتابع». */
function VisitorView({ id }: { id: string }) {
  const { t } = useTranslation();
  const openAuth = useSession((s) => s.openAuth);
  const q = useQuery({
    queryKey: ['public-card', id],
    queryFn: () => getPublicCard(id),
    retry: false,
  });
  const photo = useMemberPhoto(id, q.data?.avatar ?? '');
  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  const card = q.data ? { ...q.data, avatar: photo } : q.data;
  if (!card)
    return <p className="py-10 text-center text-sm text-sub">{t('follows.visitor.unavailable')}</p>;
  const first = card.name.trim().split(/\s+/)[0] ?? card.name;
  const join = (mode: 'signup' | 'login') => {
    rememberFollow(card.id);
    openAuth({ mode });
  };
  return (
    <div className="flex flex-col border-b border-line">
      <PublicProfile card={card}>
        <p className="mt-5 text-sm text-sub">{t('follows.visitor.body', { name: first })}</p>
        <button
          type="button"
          onClick={() => {
            join('signup');
          }}
          className="mt-3 h-12 w-full max-w-xs rounded-pill bg-brand text-base font-extrabold text-white"
        >
          {t('follows.visitor.cta', { name: first })}
        </button>
        <button
          type="button"
          onClick={() => {
            join('login');
          }}
          className="mt-2 h-10 text-sm font-bold text-air underline"
        >
          {t('follows.visitor.login')}
        </button>
      </PublicProfile>
    </div>
  );
}

function TreeRow({ card }: { card: ProfileCard }) {
  const { t } = useTranslation();
  return (
    <li className="flex items-center gap-3 py-2.5">
      <MemberLink id={card.id} className="flex min-w-0 flex-1 items-center gap-3">
        <MemberFace card={card} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold">
            {card.name}
            {card.me ? ` (${t('birthday.you')})` : null}
            {card.me ? null : (
              <FollowBadge following={card.following} followsMe={card.follows_me} />
            )}
          </span>
          {card.governorate ? (
            <span className="block truncate text-xs text-sub">{card.governorate}</span>
          ) : null}
        </span>
      </MemberLink>
      {card.me ? null : <FollowButton member={card} small />}
    </li>
  );
}

function MemberPosts({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation();
  const feed = useFeed({ author: id });
  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  if (feed.isPending)
    return <p className="py-8 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (items.length === 0)
    return (
      <p className="bg-surface px-4 py-8 text-center text-sm text-sub">
        {name} {t('khawater.empty.author')}
      </p>
    );
  const reels: ReelsList = {
    posts: items,
    hasMore: feed.hasNextPage,
    more: () => {
      if (!feed.isFetchingNextPage) void feed.fetchNextPage();
    },
  };
  return (
    <ReelsListContext value={reels}>
      <div className="flex flex-col gap-2">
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
  );
}

type Tab = 'posts' | 'tree';
/** The tab each visit was left on: coming back finds it open. */
const tabs = new Map<string, Tab>();

/** «بروفايل العضو»: any registered member, followed or not, and the people in their tree. */
export function MemberPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const back = useBack();
  const { key } = useLocation();
  const { id = '' } = useParams();
  const phone = useSession((s) => s.account?.phone);
  const q = useMemberProfile(id);
  const p = q.data;
  const [tab, setTab] = useState<Tab>(() => tabs.get(key) ?? 'posts');
  const openTab = (k: Tab) => {
    tabs.set(key, k);
    setTab(k);
  };
  const [photoOpen, setPhotoOpen] = useState(false);
  const [list, setList] = useState<FollowListKind | null>(null);
  const photo = useMemberPhoto(id, p?.avatar ?? '');
  const tree = useActionableFirst(p?.tree ?? [], id);

  if (!phone) return <VisitorView id={id} />;
  if (p?.me) return <Navigate to="/tree" replace />;
  if (q.isPending)
    return <p className="py-10 text-center text-sm text-sub">{t('common.loading')}</p>;
  if (!p)
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <p className="text-sm text-sub">{errorText(q.error)}</p>
        <Button
          variant="secondary"
          onClick={() => {
            back();
          }}
        >
          {t('member.back')}
        </Button>
      </div>
    );

  const friends = p.following && p.follows_me;
  const iKnow = p.tree.filter((c) => c.following && !c.me).length;
  const stats = [
    { key: 'followers', value: p.followers_count, open: () => setList('followers') },
    { key: 'following', value: p.following_count, open: () => setList('following') },
    { key: 'posts', value: p.posts_count, open: null },
    { key: 'tree', value: p.tree.length, open: () => openTab('tree') },
  ] as const;
  const joined = p.joined_at
    ? new Date(p.joined_at).toLocaleDateString('ar-EG', {
        timeZone: 'Africa/Cairo',
        month: 'long',
        year: 'numeric',
      })
    : '';

  return (
    <div className="flex flex-col pb-4">
      <section className="relative border-b border-line bg-surface px-4 pt-3 pb-5 text-center">
        <button
          type="button"
          aria-label={t('member.back')}
          onClick={() => {
            back();
          }}
          className="relative flex h-10 items-center gap-1.5 rounded-pill border border-line bg-surface ps-3 pe-4 text-sm font-bold text-ink shadow-sm transition-colors hover:bg-chip after:absolute after:-inset-1 after:content-['']"
        >
          <span aria-hidden className="text-lg leading-none">
            ›
          </span>
          {t('member.back')}
        </button>
        <div className="mt-1 flex flex-col items-center">
          <span className={`rounded-full p-1 ${friends ? 'bg-gold fw-glow' : 'bg-line'}`}>
            <span className="block rounded-full bg-surface p-0.5">
              {p.avatar ? (
                <button
                  type="button"
                  aria-label={t('member.photoOf', { name: p.name })}
                  onClick={() => setPhotoOpen(true)}
                  className="block rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <MemberFace card={{ ...p, avatar: photo }} size={96} />
                </button>
              ) : (
                <MemberFace card={p} size={96} />
              )}
            </span>
          </span>
          <h2 className="mt-3 flex items-center text-2xl font-extrabold text-ink">
            {p.name}
            {p.birthday ? <CakeMark /> : null}
          </h2>
          {p.badge ? <MemberBadge badge={p.badge} full className="mt-1.5" /> : null}
          {p.governorate ? <p className="mt-0.5 text-sm text-sub">{p.governorate}</p> : null}
          <OnlineNow id={p.id} />
          {friends ? (
            <p className="mt-2 rounded-pill bg-gold-soft px-3 py-0.5 text-xs font-bold text-gold-ink">
              {t('member.friends')}
            </p>
          ) : p.follows_me ? (
            <p className="mt-2 rounded-pill bg-chip px-3 py-0.5 text-xs font-bold text-ink">
              {t('member.followsYou')}
            </p>
          ) : null}
        </div>

        <dl className="mt-5 flex rounded-sheet border border-line [&>*+*]:border-s [&>*+*]:border-line">
          {stats.map((s) => (
            <div key={s.key} className="relative flex flex-1 flex-col-reverse gap-0.5 py-3">
              <dt className="text-xs text-sub">
                {s.open ? (
                  <button
                    type="button"
                    onClick={s.open}
                    className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                  >
                    {t(`member.stats.${s.key}`)}
                  </button>
                ) : (
                  t(`member.stats.${s.key}`)
                )}
              </dt>
              <dd className="text-2xl font-extrabold tabular-nums text-air">
                {formatCount(s.value)}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-5 flex justify-center">
          <FollowButton member={p} onBrand />
        </div>
        {joined ? (
          <p className="mt-3 text-xs text-sub">{t('member.joined', { date: joined })}</p>
        ) : null}
      </section>

      <div
        role="tablist"
        aria-label={p.name}
        className="flex border-b border-line bg-surface text-sm font-extrabold"
      >
        {(['posts', 'tree'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => {
              openTab(k);
            }}
            className={cn(
              'h-12 flex-1 border-b-[3px]',
              tab === k ? 'border-air text-air' : 'border-transparent text-sub',
            )}
          >
            {t(`member.tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab === 'posts' ? (
        <div className="bg-canvas pt-2 pb-2">
          <MemberPosts id={p.id} name={p.name} />
        </div>
      ) : (
        <section role="tabpanel" className="px-4 pt-3">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-base font-bold">{t('member.treeTitle', { name: p.name })}</h3>
            {iKnow > 0 ? (
              <span className="text-xs text-sub">
                {t('member.youFollow', { n: formatCount(iKnow) })}
              </span>
            ) : null}
          </div>
          {p.tree.length === 0 ? (
            <p className="mt-3 rounded-chip bg-chip p-4 text-center text-sm text-sub">
              {t('member.treeEmpty')}
            </p>
          ) : (
            <ul className="mt-1 divide-y divide-line">
              {tree.map((c) => (
                <TreeRow key={c.id} card={c} />
              ))}
            </ul>
          )}
        </section>
      )}
      <FollowListSheet
        member={p}
        kind={list}
        onClose={() => {
          setList(null);
        }}
      />
      {p.avatar ? (
        <PhotoViewer src={photo} name={p.name} open={photoOpen} onOpenChange={setPhotoOpen} />
      ) : null}
    </div>
  );
}

/** «● أونلاين دلوقتي» under the name while the member uses the app. */
function OnlineNow({ id }: { id: string }) {
  const { t } = useTranslation();
  if (!useIsOnline(id)) return null;
  return (
    <p className="mt-2 inline-flex items-center gap-1.5 rounded-pill bg-chip px-3 py-0.5 text-xs font-semibold text-ink">
      <span aria-hidden className="size-2 rounded-full bg-wa" />
      {t('member.onlineNow')}
    </p>
  );
}
