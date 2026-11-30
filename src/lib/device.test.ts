import { describe, expect, it } from 'vitest';
import { DEVICE_KEY, getDeviceId } from './device';

describe('getDeviceId', () => {
  it('creates one id and keeps it', () => {
    const id = getDeviceId();
    expect(id).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    expect(getDeviceId()).toBe(id);
    expect(localStorage.getItem(DEVICE_KEY)).toBe(id);
  });

  it('reuses the id written by the old app', () => {
    localStorage.setItem(DEVICE_KEY, 'lq2x8a-abc123def456');
    expect(getDeviceId()).toBe('lq2x8a-abc123def456');
  });

  it('replaces an invalid stored value', () => {
    localStorage.setItem(DEVICE_KEY, 'x');
    expect(getDeviceId()).not.toBe('x');
  });
});
