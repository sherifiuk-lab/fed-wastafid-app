import { CakeMark } from '@/features/birthday/CakeMark';
import { FollowBadge, FollowButton } from '@/features/follows/FollowButton';
import { MaybeMemberLink } from '@/features/follows/MemberFace';
import { FollowSection } from '@/features/follows/FollowSection';
import { LevelChip } from '@/features/levels/LevelChip';
import { ShareProfileSheet } from '@/features/follows/ShareProfileSheet';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TreeMember } from '@/api/account';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { toastError } from '@/components/ui/toast';
import { usePersonalLink, usePoints, useTree } from '@/features/account/queries';
import { firstName, formatCount } from '@/lib/format';
import { getRank } from '@/lib/rank';
import { openExternal, whatsAppChatUrl, whatsAppShareUrl } from '@/lib/whatsapp';
import { getMyAds } from '@/api/advertisers';
import { MyAdsList } from '@/features/advertiser/MyAdsList';
import { useRoles } from '@/features/advertiser/roles';
import { useSession } from '@/state/session';
import { AccountMenu, type AccountAction } from './AccountMenu';
import { DeleteAccountSheet } from './DeleteAccountSheet';
import { getMyProfile } from '@/api/account';
import { AvatarEditor } from './AvatarEditor';
import { LinkRow } from './LinkRow';
import { ChangePinSheet } from './ChangePinSheet';
import { EditProfileSheet } from './EditProfileSheet';
import { LogoutSheet } from './LogoutSheet';

const LIST_LIMIT = 300;

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5 py-3">
      <span className="text-xl font-bold tabular-nums">{formatCount(value)}</span>
      <span className="text-xs text-sub">{label}</span>
    </div>
  );
}

function SignedOut() {
  const { t } = useTranslation();
  const openAuth = useSession((s) => s.openAuth);
  return (
    <section className="flex flex-col items-center gap-3 ps-4 pe-4 py-10 text-center">
      <h2 className="text-xl font-bold">{t('tree.signedOutTitle')}</h2>
      <p className="text-sm text-sub">{t('tree.signedOutBody')}</p>
      <Button variant="primary" onClick={() => openAuth()}>
        {t('app.signIn')}
      </Button>
    </section>
  );
}

/** «شجرتي» (HANDOFF §3.4). */
export function TreePage() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const points = usePoints();
  const tree = useTree();
  const link = usePersonalLink();
  const [sheet, setSheet] = useState<AccountAction | null>(null);
  const [sharing, setSharing] = useState(false);
  const roles = useRoles();
  const [tab, setTab] = useState<'ads' | 'tree'>('ads');
  const myAds = useQuery({
    queryKey: ['my-ads', account?.phone ?? ''],
    queryFn: () => getMyAds(account?.phone ?? ''),
    enabled: Boolean(account) && roles.advertiser,
    refetchInterval: 15_000,
  });

  const extras = useQuery({
    queryKey: ['my-profile', account?.phone ?? ''],
    queryFn: () => getMyProfile(account?.phone ?? ''),
    enabled: Boolean(account),
    retry: false,
  });

  if (!account) return <SignedOut />;

  const rank = getRank(points);
  const members = tree.data ?? [];
  const joined = members.filter((m) => m.registered).length;
  const close = () => {
    setSheet(null);
  };

  const share = (url: (link: string) => string) => {
    if (!link) {
      toastError(t('tree.noPublicLink'));
      return;
    }
    openExternal(url(link));
  };
  const inviteAll = () => {
    share((l) =>
      whatsAppShareUrl(
        t('tree.inviteMessage', { first: firstName(account.name), url: l }).trimStart(),
      ),
    );
  };
  const inviteOne = (m: TreeMember) => {
    share((l) => whatsAppChatUrl(m.phone, t('tree.inviteOneMessage', { name: m.name, url: l })));
  };

  return (
    <div className="divide-y divide-line">
      <section className="relative flex flex-col items-center gap-2 ps-4 pe-4 pt-6 pb-4 text-center">
        <div className="absolute start-4 top-4">
          <AccountMenu onSelect={setSheet} />
        </div>
        <AvatarEditor />
        <h2 className="text-xl font-bold">{account.name}</h2>
        {account.governorate ? (
          <p className="text-sm text-sub">
            {t('tree.governorateLine', { name: account.governorate })}
          </p>
        ) : null}
        <p className="text-sm text-sub tabular-nums" dir="ltr">
          {account.phone}
        </p>
        {extras.data?.hide_phone && roles.advertiser ? (
          <p className="text-xs text-sub">{t('profile.hiddenBadge')}</p>
        ) : null}
        {extras.data ? (
          <LinkRow whatsapp={extras.data.contact_whatsapp} links={extras.data.links} />
        ) : null}
        <button
          type="button"
          onClick={() => {
            setSharing(true);
          }}
          className="mt-1 h-10 rounded-pill bg-brand px-5 text-sm font-extrabold text-white shadow-sm hover:opacity-90"
        >
          {t('follows.share.button')}
        </button>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="rounded-pill bg-gold-soft px-3 py-1 text-sm font-bold text-gold-ink">
            {t(`tree.rank.${rank.key}`)}
          </span>
          <LevelChip />
        </div>
        <div className="mt-1 w-full max-w-xs">
          <div
            role="progressbar"
            aria-label={t('tree.rankProgress')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={rank.progress}
            className="flex h-1.5 overflow-hidden rounded-pill bg-chip"
          >
            <div
              className="h-full rounded-pill bg-gold"
              style={{ width: `${String(rank.progress)}%` }}
            />
          </div>
          <p className="mt-1.5 text-xs text-sub">
            {rank.next
              ? t('tree.rankNext', { count: rank.remaining, rank: t(`tree.rank.${rank.next}`) })
              : t('tree.rankTop')}
          </p>
        </div>
      </section>

      {roles.advertiser ? (
        <div role="tablist" aria-label={t('tree.tabsLabel')} className="flex gap-2 ps-4 pe-4 py-3">
          {(['ads', 'tree'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tree-tab-${id}`}
              aria-selected={tab === id}
              aria-controls="tree-panel"
              onClick={() => setTab(id)}
              className="h-10 flex-1 rounded-pill bg-chip px-3 text-sm font-bold tabular-nums ring-offset-2 ring-offset-surface aria-selected:bg-ink aria-selected:text-on-ink"
            >
              {id === 'ads'
                ? t('tree.tabAds', { count: formatCount(myAds.data?.length ?? 0) })
                : t('tree.tabTree', { count: formatCount(members.length) })}
            </button>
          ))}
        </div>
      ) : null}
      {roles.advertiser && tab === 'ads' ? (
        <section
          id="tree-panel"
          role="tabpanel"
          aria-labelledby="tree-tab-ads"
          className="ps-4 pe-4 py-4"
        >
          <MyAdsList />
        </section>
      ) : (
        <div
          id="tree-panel"
          role={roles.advertiser ? 'tabpanel' : undefined}
          aria-labelledby={roles.advertiser ? 'tree-tab-tree' : undefined}
          className="divide-y divide-line"
        >
          <section className="flex divide-x divide-line">
            <Stat value={joined} label={t('tree.joined')} />
            <Stat value={members.length} label={t('tree.inTree')} />
          </section>
          <FollowSection />

          <section className="ps-4 pe-4 py-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold">{t('tree.listTitle')}</h3>
              <Button variant="wa" onClick={inviteAll}>
                {t('tree.invite')}
              </Button>
            </div>
            {tree.isPending ? (
              <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>
            ) : members.length === 0 ? (
              <p className="py-6 text-center text-sm text-sub">{t('tree.empty')}</p>
            ) : (
              <ul className="divide-y divide-line">
                {members.slice(0, LIST_LIMIT).map((m) => (
                  <li key={m.phone} className="flex items-center gap-3 py-2.5">
                    <MaybeMemberLink id={m.registered ? m.id : undefined}>
                      <Avatar name={m.name} seed={m.phone} src={m.avatar} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-base font-semibold">
                          {m.name}
                          {m.birthday ? <CakeMark /> : null}
                          <FollowBadge following={m.following} followsMe={m.follows_me} />
                        </p>
                        <p className="text-xs text-sub tabular-nums">
                          <bdi dir="ltr">{m.phone}</bdi>
                        </p>
                      </div>
                    </MaybeMemberLink>
                    {m.registered && m.id ? (
                      <FollowButton
                        member={{
                          id: m.id,
                          name: m.name,
                          following: m.following,
                          follows_me: m.follows_me,
                        }}
                        small
                      />
                    ) : m.registered ? (
                      <span className="shrink-0 rounded-chip bg-chip px-2 py-1 text-xs font-semibold text-ok">
                        {t('tree.registered')}
                      </span>
                    ) : (
                      <Button
                        variant="wa"
                        aria-label={`${t('tree.inviteOne')} ${m.name}`}
                        onClick={() => {
                          inviteOne(m);
                        }}
                      >
                        {t('tree.inviteOne')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {members.length > LIST_LIMIT ? (
              <p className="pt-2 text-center text-xs text-sub">
                {t('tree.more', { count: members.length - LIST_LIMIT })}
              </p>
            ) : null}
          </section>
        </div>
      )}

      <ShareProfileSheet
        open={sharing}
        onClose={() => {
          setSharing(false);
        }}
      />
      <EditProfileSheet open={sheet === 'edit'} onClose={close} />
      <ChangePinSheet open={sheet === 'pin'} onClose={close} />
      <LogoutSheet open={sheet === 'logout'} onClose={close} />
      <DeleteAccountSheet open={sheet === 'delete'} onClose={close} />
    </div>
  );
}
