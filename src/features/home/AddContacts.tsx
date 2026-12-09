import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { deviceContactsSource } from '@/lib/contacts/device';
import { parsePastedNumbers, parseVcf, type ContactCandidate } from '@/lib/contacts/parse';
import { normalizeEgyptianPhone } from '@/lib/phone';
import { DevicePickerSheet } from './DevicePickerSheet';
import { useAddContacts } from './useAddContacts';
import { useOpenDeviceContacts } from './useOpenDeviceContacts';

type Panel = 'paste' | 'manual' | null;

/** Ways to add numbers: device contacts, .vcf file, paste, or type one (HANDOFF §3.2.3). */
export function AddContacts({
  deviceList,
  setDeviceList,
}: {
  deviceList: ContactCandidate[] | null;
  setDeviceList: (list: ContactCandidate[] | null) => void;
}) {
  const { t } = useTranslation();
  const addContacts = useAddContacts();
  const openDevice = useOpenDeviceContacts(setDeviceList);
  const fileInput = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [pasted, setPasted] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualError, setManualError] = useState<string | undefined>();
  const unsupported = deviceContactsSource() === 'none';

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    addContacts(parseVcf(await file.text()));
  };

  const close = () => {
    setPanel(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="-ms-1 flex gap-2 overflow-x-auto ps-1 pb-1 [scrollbar-width:none]">
        <Button variant="primary" onClick={() => void openDevice()}>
          {t('home.tree.add.contacts')}
        </Button>
        <Button onClick={() => fileInput.current?.click()}>{t('home.tree.add.vcf')}</Button>
        <Button onClick={() => setPanel('paste')}>{t('home.tree.add.paste')}</Button>
        <Button onClick={() => setPanel('manual')}>{t('home.tree.add.manual')}</Button>
      </div>
      {unsupported ? <p className="text-xs text-sub">{t('home.tree.add.unsupported')}</p> : null}
      <input
        ref={fileInput}
        type="file"
        accept=".vcf,text/vcard,text/x-vcard"
        aria-label={t('home.tree.add.vcf')}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <Sheet
        open={panel === 'paste'}
        onOpenChange={(o) => !o && close()}
        title={t('home.tree.add.paste')}
      >
        <form
          className="flex flex-col gap-3 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (addContacts(parsePastedNumbers(pasted)) > 0) {
              setPasted('');
              close();
            }
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-sub">{t('home.tree.add.pasteLabel')}</span>
            <textarea
              value={pasted}
              onChange={(e) => {
                setPasted(e.target.value);
              }}
              rows={6}
              placeholder={t('home.tree.add.pastePlaceholder')}
              className="w-full rounded-chip border border-line bg-surface p-3 text-[16px] outline-none focus:border-ink"
            />
          </label>
          <Button type="submit" variant="primary" size="lg" block disabled={!pasted.trim()}>
            {t('home.tree.add.addButton')}
          </Button>
        </form>
      </Sheet>

      <Sheet
        open={panel === 'manual'}
        onOpenChange={(o) => !o && close()}
        title={t('home.tree.add.manual')}
      >
        <form
          noValidate
          className="flex flex-col gap-3 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            const phone = normalizeEgyptianPhone(manualPhone);
            if (!phone) {
              setManualError(t('auth.validation.phone'));
              return;
            }
            addContacts([{ name: manualName, phone }]);
            setManualName('');
            setManualPhone('');
            close();
          }}
        >
          <TextField
            label={t('home.tree.add.name')}
            value={manualName}
            onChange={(e) => {
              setManualName(e.target.value);
            }}
          />
          <TextField
            label={t('home.tree.add.phone')}
            type="tel"
            dir="ltr"
            maxLength={16}
            value={manualPhone}
            error={manualError}
            onChange={(e) => {
              setManualPhone(e.target.value);
              setManualError(undefined);
            }}
          />
          <Button type="submit" variant="primary" size="lg" block>
            {t('home.tree.add.addButton')}
          </Button>
        </form>
      </Sheet>

      <DevicePickerSheet
        contacts={deviceList}
        onClose={() => {
          setDeviceList(null);
        }}
        onAdd={(list) => {
          addContacts(list);
          setDeviceList(null);
        }}
      />
    </div>
  );
}
