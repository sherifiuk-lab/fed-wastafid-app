import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUpdateSheet } from './AppUpdateSheet';

const phone = vi.hoisted(() => ({ build: '6' }));
vi.mock('@capacitor/core', async (original) => ({
  ...(await original<object>()),
  Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true },
}));
vi.mock('@capacitor/app', () => ({
  App: { getInfo: () => Promise.resolve({ build: phone.build, version: '1.0.5-site+push.n1' }) },
}));
vi.mock('@/lib/appFlavor', () => ({
  getAppFlavor: () => Promise.resolve({ channel: 'site', push: true, nativeLevel: 1 }),
}));
vi.mock('@/api/appRelease', () => ({
  getLatestAndroidApp: () =>
    Promise.resolve({
      versionCode: 10,
      versionName: '1.0.9',
      notes: '',
      bytes: 1,
      url: 'https://rontab.com/app.apk',
    }),
}));

const open = async () => {
  const view = render(<AppUpdateSheet />);
  await act(() => vi.advanceTimersByTimeAsync(6_000));
  return view;
};

describe('AppUpdateSheet', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    phone.build = '6';
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('tells an old app about the new one, at most once a day', async () => {
    const first = await open();
    expect(screen.getByRole('dialog')).toHaveTextContent('1.0.9');
    act(() => {
      screen.getByRole('button', { name: 'بعدين' }).click();
    });
    first.unmount();

    const again = await open();
    expect(screen.queryByRole('dialog')).toBeNull();
    again.unmount();

    vi.setSystemTime(Date.now() + 86_400_000);
    await open();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('says nothing to an app that is already the newest', async () => {
    phone.build = '10';
    await open();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
