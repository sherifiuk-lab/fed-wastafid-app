import { useTranslation } from 'react-i18next';
import { ExternalLinkButton } from '@/components/ExternalLinkButton';
import { Button } from '@/components/ui/Button';
import { openExternal, whatsAppChatUrl } from '@/lib/whatsapp';

/** The extra WhatsApp number and the external links of a profile, as coloured buttons. */
export function LinkRow({ whatsapp, links }: { whatsapp: string; links: readonly string[] }) {
  const { t } = useTranslation();
  if (!whatsapp && !links.length) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {whatsapp ? (
        <Button variant="wa" onClick={() => openExternal(whatsAppChatUrl(whatsapp, ''))}>
          {t('advertiserPage.contact')}
        </Button>
      ) : null}
      {links.map((l) => (
        <ExternalLinkButton key={l} url={l} />
      ))}
    </div>
  );
}
