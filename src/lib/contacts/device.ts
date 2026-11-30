import { Capacitor } from '@capacitor/core';
import { Contacts } from '@capacitor-community/contacts';

/** Where device contacts can come from on this platform. */
export type DeviceContactsSource = 'native' | 'web-picker' | 'none';

interface WebContact {
  name?: string[];
  tel?: string[];
}
interface WebContactsManager {
  select: (props: string[], options: { multiple: boolean }) => Promise<WebContact[]>;
}

function webContacts(): WebContactsManager | null {
  const nav = navigator as Navigator & { contacts?: WebContactsManager };
  return 'ContactsManager' in window && nav.contacts ? nav.contacts : null;
}

export function deviceContactsSource(): DeviceContactsSource {
  if (Capacitor.isNativePlatform()) return 'native';
  return webContacts() ? 'web-picker' : 'none';
}

/** Chrome on Android: the system picker (must be called from a tap). */
export async function pickWithWebPicker(): Promise<{ name: string; phone: string }[]> {
  const manager = webContacts();
  if (!manager) return [];
  const picked = await manager.select(['name', 'tel'], { multiple: true });
  return picked.flatMap((c) =>
    (c.tel ?? []).map((tel) => ({ name: c.name?.[0]?.trim() ?? '', phone: tel })),
  );
}

/** Android/iOS app: reads the address book after permission. Null when permission is refused. */
export async function readNativeContacts(): Promise<{ name: string; phone: string }[] | null> {
  const permission = await Contacts.requestPermissions();
  if (permission.contacts !== 'granted' && permission.contacts !== 'limited') return null;
  const { contacts } = await Contacts.getContacts({ projection: { name: true, phones: true } });
  return contacts.flatMap((c) =>
    (c.phones ?? []).map((p) => ({ name: c.name?.display?.trim() ?? '', phone: p.number ?? '' })),
  );
}
