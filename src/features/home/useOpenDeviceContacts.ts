import { useTranslation } from 'react-i18next';
import { toastError } from '@/components/ui/toast';
import { deviceContactsSource, pickWithWebPicker, readNativeContacts } from '@/lib/contacts/device';
import { dedupeCandidates, type ContactCandidate } from '@/lib/contacts/parse';
import { saveConsent } from './consent';
import { useAddContacts } from './useAddContacts';

/** Opens the device contacts (after consent), used by the button and the consent sheet. */
export function useOpenDeviceContacts(onNative: (list: ContactCandidate[]) => void) {
  const { t } = useTranslation();
  const addContacts = useAddContacts();
  return async () => {
    void saveConsent('accepted');
    const source = deviceContactsSource();
    try {
      if (source === 'web-picker') {
        addContacts(await pickWithWebPicker());
      } else if (source === 'native') {
        const list = await readNativeContacts();
        if (!list) toastError(t('home.tree.add.denied'));
        else onNative(dedupeCandidates(list));
      } else {
        toastError(t('home.tree.add.unsupported'));
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        toastError(t('home.tree.add.failed'));
    }
  };
}
