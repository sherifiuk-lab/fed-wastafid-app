import { beforeEach, describe, expect, it } from 'vitest';
import { LEGACY_USER_KEY } from './session';
import {
  filterContacts,
  isNewContact,
  LEGACY_STAGING_KEY,
  readLegacyStaging,
  useTree,
} from './tree';

const OWNER = '01012345678';

describe('tree contacts', () => {
  beforeEach(async () => {
    await useTree.getState().load(OWNER);
  });

  it('adds new numbers on top and skips duplicates and my own number', () => {
    const tree = useTree.getState();
    expect(tree.add([{ name: 'أ', phone: '01111111111' }])).toEqual({
      added: ['01111111111'],
      duplicates: 0,
    });
    expect(
      useTree.getState().add([
        { name: 'ب', phone: '01222222222' },
        { name: 'أ', phone: '01111111111' },
        { name: 'أنا', phone: OWNER },
      ]),
    ).toEqual({ added: ['01222222222'], duplicates: 2 });
    expect(useTree.getState().contacts.map((c) => c.phone)).toEqual(['01222222222', '01111111111']);
  });

  it('tracks admin and WhatsApp status for the filters', () => {
    useTree.getState().add([
      { name: 'أ', phone: '01111111111' },
      { name: 'ب', phone: '01222222222' },
      { name: 'ج', phone: '01533333333' },
    ]);
    useTree.getState().markKnown(['01533333333']);
    useTree.getState().markSentToAdmin(['01111111111', '01222222222'], ['01222222222']);
    useTree.getState().markWhatsAppSent('01111111111');
    const list = useTree.getState().contacts;
    expect(list.filter(isNewContact)).toEqual([]);
    expect(list.find((c) => c.phone === '01111111111')?.adminSentAt).toBeTypeOf('number');
    expect(list.find((c) => c.phone === '01222222222')).toMatchObject({
      known: true,
      adminSentAt: null,
    });
    expect(filterContacts(list, 'sent').map((c) => c.phone)).toEqual(['01111111111']);
  });

  it('imports the old app list for the same member only', () => {
    localStorage.setItem(LEGACY_USER_KEY, JSON.stringify({ phone: OWNER }));
    localStorage.setItem(
      LEGACY_STAGING_KEY,
      JSON.stringify([
        { name: 'سعيد', phone: '01022222222', alreadySent: true, adminSentAt: 1700000000000 },
        { name: 'نور', phone: '01133333333', alreadySent: true, sentAt: 1700000000001 },
        { name: 'x', phone: 'bad' },
      ]),
    );
    expect(readLegacyStaging(OWNER)).toMatchObject([
      { phone: '01022222222', known: false, adminSentAt: 1700000000000, waSentAt: null },
      { phone: '01133333333', known: true, adminSentAt: null, waSentAt: 1700000000001 },
    ]);
    expect(readLegacyStaging('01299999999')).toEqual([]);
  });
});
