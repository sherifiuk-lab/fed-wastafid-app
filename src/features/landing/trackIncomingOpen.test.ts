import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as home from '@/api/home';
import { openKey, trackIncomingOpen } from './trackIncomingOpen';

vi.mock('@/api/home', () => ({ trackOpen: vi.fn() }));

const AD = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

describe('trackIncomingOpen', () => {
  beforeEach(() => {
    vi.mocked(home.trackOpen).mockReset().mockResolvedValue({ counted: true, awarded: 1 });
  });

  it('reports once per device and link', async () => {
    expect(await trackIncomingOpen({ refPhone: '01012345678', adId: AD }, null)).toBe(true);
    expect(home.trackOpen).toHaveBeenCalledWith(
      '01012345678',
      AD,
      expect.stringMatching(/^[A-Za-z0-9-]{8,64}$/),
    );
    expect(localStorage.getItem(openKey('01012345678', AD))).toBe('1');
    expect(await trackIncomingOpen({ refPhone: '01012345678', adId: AD }, null)).toBe(false);
    expect(home.trackOpen).toHaveBeenCalledTimes(1);
  });

  it('treats the plain invite link separately from an ad link', async () => {
    await trackIncomingOpen({ refPhone: '01012345678', adId: AD }, null);
    await trackIncomingOpen({ refPhone: '01012345678', adId: null }, null);
    expect(home.trackOpen).toHaveBeenLastCalledWith('01012345678', null, expect.any(String));
    expect(home.trackOpen).toHaveBeenCalledTimes(2);
  });

  it('skips my own link and links without an owner', async () => {
    expect(await trackIncomingOpen({ refPhone: '01012345678', adId: null }, '01012345678')).toBe(
      false,
    );
    expect(await trackIncomingOpen({ refPhone: null, adId: AD }, null)).toBe(false);
    expect(home.trackOpen).not.toHaveBeenCalled();
  });

  it('retries next time if the request failed', async () => {
    vi.mocked(home.trackOpen).mockRejectedValueOnce(new Error('offline'));
    expect(await trackIncomingOpen({ refPhone: '01112345678', adId: null }, null)).toBe(false);
    expect(localStorage.getItem(openKey('01112345678', null))).toBeNull();
    expect(await trackIncomingOpen({ refPhone: '01112345678', adId: null }, null)).toBe(true);
  });
});
