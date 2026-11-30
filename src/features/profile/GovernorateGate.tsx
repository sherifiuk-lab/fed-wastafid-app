import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { updateMyProfile } from '@/api/account';
import { Button } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { GOVERNORATES } from '@/lib/governorates';
import { useSession } from '@/state/session';

/** Older accounts have no governorate: ask once (HANDOFF §3.1). */
export function GovernorateGate() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const account = useSession((s) => s.account);
  const authOpen = useSession((s) => Boolean(s.auth));
  const update = useSession((s) => s.update);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);

  const open = Boolean(account && !account.governorate && !authOpen);

  const save = async () => {
    if (!account) return;
    if (!value) {
      setInvalid(true);
      return;
    }
    setSaving(true);
    try {
      await updateMyProfile(account.phone, account.name, value);
      update({ governorate: value });
      toast(t('governorateGate.saved'));
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={() => undefined}
      dismissible={false}
      title={t('governorateGate.title')}
      description={t('governorateGate.body')}
    >
      <div className="flex flex-col gap-4 pb-2">
        <SelectField
          label={t('auth.governorate')}
          placeholder={t('auth.chooseGovernorate')}
          options={GOVERNORATES}
          value={value}
          error={invalid ? t('auth.validation.governorate') : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setInvalid(false);
          }}
        />
        <Button variant="primary" size="lg" block disabled={saving} onClick={() => void save()}>
          {saving ? t('common.saving') : t('common.save')}
        </Button>
      </div>
    </Sheet>
  );
}
