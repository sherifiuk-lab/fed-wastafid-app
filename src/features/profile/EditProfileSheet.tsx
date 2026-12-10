import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { getMyProfile, saveMyProfile, setShowOnline } from '@/api/account';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useRoles } from '@/features/advertiser/roles';
import { profileSchema, type ProfileInput } from '@/features/auth/schemas';
import { governorateOptions } from '@/lib/governorates';
import { useSession } from '@/state/session';
import { AvatarEditor } from './AvatarEditor';
import { cleanLinks, MAX_LINKS, normalizeEgPhone, normalizeLink } from './profileLinks';

/** «تعديل البروفايل»: photo, name, governorate, an extra WhatsApp number and up to 4 links. */
export function EditProfileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const account = useSession((s) => s.account);
  const update = useSession((s) => s.update);
  const roles = useRoles();
  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    values: { name: account?.name ?? '', governorate: account?.governorate ?? '' },
  });
  const { errors, isSubmitting } = form.formState;
  const extras = useQuery({
    queryKey: ['my-profile', account?.phone ?? ''],
    queryFn: () => getMyProfile(account?.phone ?? ''),
    enabled: open && Boolean(account),
  });
  const loaded = extras.data;
  // What the member typed; until they touch a field it shows what is saved.
  const [draft, setDraft] = useState<{ whatsapp?: string; links?: string[]; hide?: boolean }>({});
  const whatsapp = draft.whatsapp ?? loaded?.contact_whatsapp ?? '';
  const links = draft.links ?? loaded?.links ?? [];
  const hide = draft.hide ?? loaded?.hide_phone ?? false;
  const setWhatsapp = (whatsapp: string) => setDraft((d) => ({ ...d, whatsapp }));
  const setLinks = (links: string[]) => setDraft((d) => ({ ...d, links }));
  const setHide = (hide: boolean) => setDraft((d) => ({ ...d, hide }));
  const [problem, setProblem] = useState<{ whatsapp?: string; link?: string }>({});
  // «أظهر إني أونلاين» flips at once and is saved on its own (not with the form).
  const [showOnline, setShowOnlineDraft] = useState<boolean | null>(null);

  const submit = form.handleSubmit(async (v) => {
    if (!account) return;
    const phone = normalizeEgPhone(whatsapp);
    const bad = links.find((l) => l.trim() && !normalizeLink(l));
    if (phone === null || bad !== undefined) {
      setProblem({
        ...(phone === null ? { whatsapp: t('profile.badWhatsapp') } : {}),
        ...(bad !== undefined ? { link: t('profile.badLink') } : {}),
      });
      return;
    }
    setProblem({});
    try {
      await saveMyProfile(account.phone, {
        name: v.name,
        governorate: v.governorate,
        contact_whatsapp: phone,
        hide_phone: roles.advertiser && hide,
        links: cleanLinks(links),
      });
      update({ name: v.name.trim(), governorate: v.governorate });
      void queryClient.invalidateQueries({ queryKey: ['my-profile', account.phone] });
      setDraft({});
      toast(t('profile.saved'));
      onClose();
    } catch (e) {
      toastError(errorText(e));
    }
  });

  const err = (m?: string) => (m ? t(m as 'auth.validation.name') : undefined);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={t('profile.editTitle')}>
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 pb-2">
        <AvatarEditor inSheet />
        <TextField
          label={t('auth.name')}
          error={err(errors.name?.message)}
          {...form.register('name')}
        />
        <SelectField
          label={t('auth.governorate')}
          placeholder={t('auth.chooseGovernorate')}
          options={governorateOptions(account?.governorate)}
          error={err(errors.governorate?.message)}
          {...form.register('governorate')}
        />
        <TextField
          label={t('profile.whatsapp')}
          hint={t('profile.whatsappHint')}
          dir="ltr"
          inputMode="tel"
          placeholder="01XXXXXXXXX"
          value={whatsapp}
          error={problem.whatsapp}
          onChange={(e) => setWhatsapp(e.target.value)}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold text-sub">
            {t('profile.links', { max: MAX_LINKS })}
          </legend>
          {links.map((l, i) => (
            <div key={i} className="flex items-start gap-2">
              <div className="flex-1">
                <TextField
                  label={t('profile.linkN', { n: i + 1 })}
                  dir="ltr"
                  inputMode="url"
                  placeholder="https://"
                  value={l}
                  error={i === 0 ? problem.link : undefined}
                  onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))}
                />
              </div>
              <Button
                className="mt-7"
                aria-label={t('profile.removeLink', { n: i + 1 })}
                onClick={() => setLinks(links.filter((_, j) => j !== i))}
              >
                ✕
              </Button>
            </div>
          ))}
          {links.length < MAX_LINKS ? (
            <Button className="self-start" onClick={() => setLinks([...links, ''])}>
              + {t('profile.addLink')}
            </Button>
          ) : null}
          {links.length ? <p className="text-xs text-sub">{t('profile.primaryLinkHint')}</p> : null}
        </fieldset>
        {roles.advertiser ? (
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={hide}
              onChange={(e) => setHide(e.target.checked)}
              className="mt-1 size-5 accent-[var(--color-ink)]"
            />
            <span>{t('profile.hidePhone')}</span>
          </label>
        ) : null}
        <label className="flex items-start gap-2 rounded-chip bg-chip p-3 text-sm">
          <input
            type="checkbox"
            role="switch"
            checked={showOnline ?? loaded?.show_online ?? true}
            disabled={!loaded}
            onChange={(e) => {
              if (!account) return;
              const on = e.target.checked;
              setShowOnlineDraft(on);
              setShowOnline(account.phone, on)
                .then(() => {
                  toast(t('profile.showOnlineSaved'));
                  void queryClient.invalidateQueries({ queryKey: ['my-profile', account.phone] });
                })
                .catch((err: unknown) => {
                  setShowOnlineDraft(null);
                  toastError(errorText(err));
                });
            }}
            className="mt-1 size-5 accent-[var(--color-ink)]"
          />
          <span>
            <span className="block font-semibold">{t('profile.showOnline')}</span>
            <span className="mt-0.5 block text-xs text-sub">{t('profile.showOnlineHint')}</span>
          </span>
        </label>
        <Button type="submit" variant="primary" size="lg" block disabled={isSubmitting}>
          {isSubmitting ? t('common.saving') : t('common.save')}
        </Button>
      </form>
    </Sheet>
  );
}
