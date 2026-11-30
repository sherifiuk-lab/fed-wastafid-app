import { Clipboard } from '@capacitor/clipboard';
import { useTranslation } from 'react-i18next';
import { WhatsAppIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { toast, toastError } from '@/components/ui/toast';
import { usePersonalLink } from '@/features/account/queries';
import { openExternal, whatsAppShareUrl } from '@/lib/whatsapp';
import { useShareTextFor } from './useWhatsAppSend';

/** «رابط دعوتك» (HANDOFF §3.2.4). */
export function InviteSection() {
  const { t } = useTranslation();
  const link = usePersonalLink();
  const textFor = useShareTextFor();

  const copy = async () => {
    if (!link) {
      toastError(t('tree.noPublicLink'));
      return;
    }
    try {
      await Clipboard.write({ string: link });
      toast(t('home.invite.copied'));
    } catch {
      toastError(t('errors.copyFailed'));
    }
  };

  return (
    <section aria-labelledby="invite-title" className="ps-4 pe-4 py-4">
      <h2 id="invite-title" className="text-lg font-bold">
        {t('home.invite.title')}
      </h2>
      <p className="mt-1 text-sm text-sub">{t('home.invite.body')}</p>
      {link ? (
        <p className="mt-3 truncate rounded-chip bg-chip px-3 py-2 text-sm tabular-nums" dir="ltr">
          {link}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        <Button
          variant="wa"
          className="flex-1"
          onClick={() => {
            const text = textFor(null);
            if (text) openExternal(whatsAppShareUrl(text));
          }}
        >
          <WhatsAppIcon />
          {t('home.invite.sendWa')}
        </Button>
        <Button className="flex-1" onClick={() => void copy()}>
          {t('home.invite.copy')}
        </Button>
      </div>
    </section>
  );
}
