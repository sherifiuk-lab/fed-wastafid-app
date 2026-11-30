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
import { useSession } from '@/state/session';
import { AvatarEditor } from './AvatarEditor';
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
  const [sheet, setSheet] = useState<'edit' | 'pin' | 'logout' | null>(null);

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
      <section className="flex flex-col items-center gap-2 ps-4 pe-4 pt-6 pb-4 text-center">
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
        <span className="rounded-pill bg-gold-soft px-3 py-1 text-sm font-bold text-gold-ink">
          {t(`tree.rank.${rank.key}`)}
        </span>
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

      <section className="flex divide-x divide-line">
        <Stat value={joined} label={t('tree.joined')} />
        <Stat value={members.length} label={t('tree.inTree')} />
      </section>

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
                <Avatar name={m.name} seed={m.phone} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold">{m.name}</p>
                  <p className="text-xs text-sub tabular-nums">
                    <bdi dir="ltr">{m.phone}</bdi>
                  </p>
                </div>
                {m.registered ? (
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

      <section className="flex flex-col gap-2 ps-4 pe-4 py-4">
        <h3 className="mb-1 text-lg font-bold">{t('profile.settings')}</h3>
        <Button block onClick={() => setSheet('edit')}>
          {t('profile.edit')}
        </Button>
        <Button block onClick={() => setSheet('pin')}>
          {t('profile.changePin')}
        </Button>
        <Button block variant="danger" onClick={() => setSheet('logout')}>
          {t('profile.logout')}
        </Button>
      </section>

      <EditProfileSheet open={sheet === 'edit'} onClose={close} />
      <ChangePinSheet open={sheet === 'pin'} onClose={close} />
      <LogoutSheet open={sheet === 'logout'} onClose={close} />
    </div>
  );
}
