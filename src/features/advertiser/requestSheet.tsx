import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyAdvertiserRequest, requestAdvertiser } from '@/api/advertisers';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { useErrorText } from '@/features/account/useErrorText';
import { digitsOnly } from '@/lib/phone';
import { useSession } from '@/state/session';
import { categoryForSave, hasCategory, NO_CATEGORY } from './category';
import { CategoryPicker } from './pickers';
import { useAdvertiserSheets } from './sheetsStore';

const requestKey = (phone: string) => ['advertiser-request', phone] as const;

function Choice({
  checked,
  label,
  onSelect,
}: {
  checked: boolean;
  label: string;
  onSelect: () => void;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2 rounded-chip bg-chip px-3 text-sm font-semibold has-checked:bg-ink has-checked:text-on-ink">
      <input type="radio" checked={checked} onChange={onSelect} className="size-4 accent-current" />
      {label}
    </label>
  );
}

/** «نشر» for members who aren't advertisers yet: ask the admin (answer within an hour). */
export function AdvertiserRequestForm() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const account = useSession((s) => s.account);
  const close = useAdvertiserSheets((s) => s.close);
  const phone = account?.phone ?? '';
  const latest = useQuery({
    queryKey: requestKey(phone),
    queryFn: () => getMyAdvertiserRequest(phone),
    enabled: Boolean(phone),
  });
  const [sameName, setSameName] = useState(true);
  const [name, setName] = useState('');
  const [samePhone, setSamePhone] = useState(true);
  const [contact, setContact] = useState('');
  const [category, setCategory] = useState(NO_CATEGORY);
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () =>
      requestAdvertiser(phone, {
        name: sameName ? (account?.name ?? '') : name.trim(),
        contactPhone: samePhone ? phone : digitsOnly(contact),
        category: categoryForSave(category),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: requestKey(phone) });
    },
    onError: (e) => {
      setError(errorText(e));
    },
  });

  if (latest.isPending) {
    return <p className="py-6 text-center text-sm text-sub">{t('common.loading')}</p>;
  }
  if (latest.data?.status === 'pending') {
    return (
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <p className="text-4xl" aria-hidden>
          ⏳
        </p>
        <p className="text-base font-bold">{t('advertiser.request.sentTitle')}</p>
        <p className="text-sm text-sub">{t('advertiser.request.sentBody')}</p>
        <Button variant="primary" size="lg" block onClick={close}>
          {t('advertiser.request.ok')}
        </Button>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        if (!sameName && name.trim().length < 2) {
          setError(t('advertiser.request.noName'));
          return;
        }
        if (!samePhone && !/^01[0125]\d{8}$/.test(digitsOnly(contact))) {
          setError(t('advertiser.request.badPhone'));
          return;
        }
        if (!hasCategory(category)) {
          setError(t('advertiser.request.noCategory'));
          return;
        }
        send.mutate();
      }}
    >
      {latest.data?.status === 'rejected' ? (
        <p className="rounded-chip bg-live-soft px-3 py-2 text-sm text-danger">
          {t('advertiser.request.rejected')}
          {latest.data.review_note
            ? ` ${t('advertiser.reason', { note: latest.data.review_note })}`
            : ''}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-chip bg-gold-soft px-3 py-2 text-sm font-semibold text-gold-ink"
        >
          {error}
        </p>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-semibold text-sub">
          {t('advertiser.request.nameQuestion')}
        </legend>
        <Choice
          checked={sameName}
          label={t('advertiser.request.sameName', { name: account?.name ?? '' })}
          onSelect={() => {
            setSameName(true);
          }}
        />
        <Choice
          checked={!sameName}
          label={t('advertiser.request.otherName')}
          onSelect={() => {
            setSameName(false);
          }}
        />
        {!sameName ? (
          <TextField
            label={t('advertiser.request.nameLabel')}
            maxLength={60}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
            }}
          />
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-semibold text-sub">
          {t('advertiser.request.phoneQuestion')}
        </legend>
        <Choice
          checked={samePhone}
          label={t('advertiser.request.samePhone', { phone: `⁦${phone}⁩` })}
          onSelect={() => {
            setSamePhone(true);
          }}
        />
        <Choice
          checked={!samePhone}
          label={t('advertiser.request.otherPhone')}
          onSelect={() => {
            setSamePhone(false);
          }}
        />
        {!samePhone ? (
          <TextField
            label={t('advertiser.request.phoneLabel')}
            type="tel"
            inputMode="tel"
            dir="ltr"
            maxLength={16}
            value={contact}
            onChange={(e) => {
              setContact(e.target.value);
            }}
          />
        ) : null}
      </fieldset>

      <CategoryPicker value={category} onChange={setCategory} />

      <p className="rounded-chip bg-chip px-3 py-2 text-sm">🔔 {t('advertiser.request.note')}</p>
      <Button type="submit" variant="primary" size="lg" block disabled={send.isPending}>
        {send.isPending ? t('common.saving') : t('advertiser.request.submit')}
      </Button>
    </form>
  );
}
