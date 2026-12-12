import { afterEach, describe, expect, it } from 'vitest';
import { HANDOFF_PREFIX, importHandoff } from './handoff';

const encode = (o: unknown) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

const session = JSON.stringify({ phone: '01012345678', token: 'a'.repeat(64), name: 'منى' });

function at(hash: string) {
  window.history.replaceState(null, '', `/?r=abc${hash}`);
  return window.location;
}

afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('session handoff to the new domain', () => {
  it('stores the session and removes it from the address bar', () => {
    const loc = at(HANDOFF_PREFIX + encode({ 'CapacitorStorage.fw_session_v1': session }));
    expect(importHandoff(loc)).toBe(true);
    expect(localStorage.getItem('CapacitorStorage.fw_session_v1')).toBe(session);
    expect(window.location.hash).toBe('');
    expect(window.location.search).toBe('?r=abc');
  });

  it('ignores malformed sessions and never overwrites what is already here', () => {
    localStorage.setItem('fw_device_id', 'existing-device-1');
    const bad = JSON.stringify({ phone: '123', token: 'x' });
    const loc = at(
      HANDOFF_PREFIX +
        encode({ 'CapacitorStorage.fw_session_v1': bad, fw_device_id: 'other-device-22' }),
    );
    expect(importHandoff(loc)).toBe(false);
    expect(localStorage.getItem('CapacitorStorage.fw_session_v1')).toBeNull();
    expect(localStorage.getItem('fw_device_id')).toBe('existing-device-1');
  });

  it('does nothing without a handoff fragment', () => {
    expect(importHandoff(at('#/rewards'))).toBe(false);
    expect(window.location.hash).toBe('#/rewards');
  });

  it('never throws when the browser blocks storage (the app must still start)', () => {
    const blocked = {
      getItem() {
        throw new DOMException('denied', 'SecurityError');
      },
      setItem() {
        throw new DOMException('denied', 'SecurityError');
      },
    } as unknown as Storage;
    const loc = at(HANDOFF_PREFIX + encode({ 'CapacitorStorage.fw_session_v1': session }));
    expect(importHandoff(loc, blocked)).toBe(false);
    expect(window.location.hash).toBe('');
  });
});
