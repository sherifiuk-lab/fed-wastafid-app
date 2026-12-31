import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getPushStats, saveWebPushKey } from '@/api/dayAdmin';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/toast';
import { Share } from './Share';
import { useAdminMutation } from './useAdminMutation';

/** A new sending key: the public half, and «public.secret» for the server (WEB_PUSH_KEY). */
async function makeKey(): Promise<{ publicKey: string; secret: string }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const publicKey = btoa(String.fromCharCode(...raw))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const { d = '' } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { publicKey, secret: `${publicKey}.${d}` };
}

/**
 * Browsers and iPhones need a sending key, once. It is made here in the admin's browser and copied
 * to the server's secrets by hand: it never passes through the database or the site's code.
 */
function KeySetup() {
  const { t } = useTranslation();
  const [made, setMade] = useState<{ publicKey: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const save = useAdminMutation(saveWebPushKey, t('admin.push.key.done'));
  const copy = async () => {
    const key = made ?? (await makeKey());
    setMade(key);
    try {
      await navigator.clipboard.writeText(key.secret);
      setCopied(true);
      toast(t('admin.push.key.copied'));
    } catch {
      toast(t('admin.push.key.copyFailed'));
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-chip p-4 text-sm leading-relaxed">
      <p className="font-bold">{t('admin.push.key.title')}</p>
      <p>{t('admin.push.key.why')}</p>
      <ol className="list-decimal space-y-1 ps-5">
        <li>{t('admin.push.key.step1')}</li>
        <li>{t('admin.push.key.step2')}</li>
        <li>
          {t('admin.push.key.step3')} <bdi className="font-bold">WEB_PUSH_KEY</bdi>
        </li>
        <li>{t('admin.push.key.step4')}</li>
      </ol>
      <Button size="lg" variant={copied ? 'ghost' : 'primary'} onClick={() => void copy()}>
        {t('admin.push.key.copy')}
      </Button>
      <Button
        size="lg"
        variant="primary"
        disabled={!copied || !made || save.isPending}
        onClick={() => {
          if (made) save.mutate(made.publicKey);
        }}
      >
        {t('admin.push.key.saved')}
      </Button>
      <p className="text-sub">{t('admin.push.key.warn')}</p>
    </div>
  );
}

/** «إشعارات الموبايل»: how many can be reached and how, and whether the day's message is opened. */
export function PushPanel({ members }: { members: number }) {
  const { t } = useTranslation();
  const q = useQuery({ queryKey: ['admin', 'push-stats'], queryFn: getPushStats });
  const s = q.data;
  if (!s) return null;
  return (
    <section className="flex flex-col gap-3 border-b border-line px-4 py-4">
      <h3 className="font-bold">{t('admin.push.title')}</h3>
      <Share label={t('admin.push.android')} n={s.android} of={members} />
      <Share label={t('admin.push.web')} n={s.web} of={members} />
      <Share label={t('admin.push.ios')} n={s.ios} of={members} />
      <h4 className="mt-1 text-sm font-bold">{t('admin.push.week')}</h4>
      {s.week.digest + s.week.away > 0 ? (
        <>
          <Share label={t('admin.push.digest')} n={s.week.digest_opened} of={s.week.digest} />
          <Share label={t('admin.push.away')} n={s.week.away_opened} of={s.week.away} />
        </>
      ) : (
        <p className="text-sm text-sub">{t('admin.push.none')}</p>
      )}
      {s.key ? null : <KeySetup />}
    </section>
  );
}
