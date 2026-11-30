import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '@/lib/storage';
import { LEGACY_USER_KEY, SESSION_KEY, readLegacyUser, useSession } from './session';

const TOKEN = 'a'.repeat(64);

describe('session', () => {
  beforeEach(() => {
    useSession.setState({
      ready: false,
      account: null,
      referral: null,
      legacyPhone: null,
      auth: null,
    });
  });

  it('adopts the old app session so members stay signed in', async () => {
    localStorage.setItem(
      LEGACY_USER_KEY,
      JSON.stringify({
        name: 'منى',
        phone: '01012345678',
        token: TOKEN,
        points: 7,
        governorate: 'الجيزة',
      }),
    );
    await useSession.getState().hydrate('');
    expect(useSession.getState().account).toMatchObject({
      phone: '01012345678',
      token: TOKEN,
      points: 7,
      governorate: 'الجيزة',
    });
  });

  it('remembers an old phone without a session', () => {
    localStorage.setItem(LEGACY_USER_KEY, JSON.stringify({ name: 'منى', phone: '01012345678' }));
    expect(readLegacyUser()).toEqual({ account: null, phone: '01012345678' });
  });

  it('keeps the referral from the launch link until sign-up', async () => {
    await useSession.getState().hydrate('?r=gqq2xa&n=سارة&v=2');
    expect(useSession.getState().referral).toEqual({
      refPhone: '01012345678',
      invitedBy: 'سارة (01012345678)',
    });
  });

  it('persists sign-in and clears it on sign-out', async () => {
    const account = {
      token: TOKEN,
      name: 'أحمد',
      phone: '01112345678',
      points: 1,
      invitedBy: null,
      avatar: '',
      governorate: 'القاهرة',
      registeredAt: null,
    };
    useSession.getState().signIn(account);
    await vi.waitFor(async () => {
      expect(await storage.get(SESSION_KEY)).toEqual(account);
    });
    useSession.getState().signOut();
    expect(useSession.getState().account).toBeNull();
    await vi.waitFor(async () => {
      expect(await storage.get(SESSION_KEY)).toBeNull();
    });
  });
});
