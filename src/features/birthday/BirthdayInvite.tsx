import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CakeIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { storage } from '@/lib/storage';
import { useSession } from '@/state/session';
import { useMyBirthday } from './queries';
import { useBirthdayUi } from './ui';

const DISMISS_KEY = 'fw_birthday_invite_dismissed';

/** One quiet card on Home for members who have not saved a birthday yet. */
export function BirthdayInvite() {
  const { t } = useTranslation();
  const phone = useSession((s) => s.account?.phone);
  const { data } = useMyBirthday();
  const setOpen = useBirthdayUi((s) => s.setOpen);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void storage.get<string>(DISMISS_KEY).then((saved) => {
      if (!cancelled) setDismissed(saved === phone);
    });
    return () => {
      cancelled = true;
    };
  }, [phone]);

  if (!phone || dismissed || !data?.enabled || data.set) return null;
  return (
    <section className="flex items-center gap-3 ps-4 pe-4 py-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold-soft text-gold-ink">
        <CakeIcon size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-bold">{t('birthday.inviteTitle')}</h2>
        <p className="text-xs text-sub">{t('birthday.inviteBody')}</p>
      </div>
      <div className="flex shrink-0 flex-col gap-1">
        <Button
          variant="primary"
          onClick={() => {
            setOpen(true);
          }}
        >
          {t('birthday.inviteOpen')}
        </Button>
        <button
          type="button"
          className="relative text-xs text-sub underline after:absolute after:-inset-2 after:content-['']"
          onClick={() => {
            setDismissed(true);
            void storage.set(DISMISS_KEY, phone);
          }}
        >
          {t('birthday.inviteLater')}
        </button>
      </div>
    </section>
  );
}
