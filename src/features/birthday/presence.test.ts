import { afterEach, describe, expect, it } from 'vitest';
import { applyPresencePing, resetPresence, selectSeconds, usePresence } from './presence';

describe('presence store', () => {
  afterEach(resetPresence);

  it('forgets the previous member when another one signs in', () => {
    usePresence.setState({ base: 900, pending: 120, counted: true, streak: 6, blocked: true });
    expect(selectSeconds(usePresence.getState())).toBe(1020);
    resetPresence();
    const s = usePresence.getState();
    expect(s.base).toBeNull();
    expect(s.pending).toBe(0);
    expect(s.counted).toBe(false);
    expect(s.streak).toBe(0);
    expect(s.blocked).toBe(false);
    expect(selectSeconds(s)).toBe(0);
  });
});

describe('«ميلادي» part of the one time ping', () => {
  afterEach(resetPresence);

  it('takes the server numbers and says when today was just counted', () => {
    expect(
      applyPresencePing({
        ok: true,
        seconds: 1800,
        required: 1800,
        counted: true,
        newly: true,
        streak: 3,
      }),
    ).toBe(true);
    const s = usePresence.getState();
    expect(s.base).toBe(1800);
    expect(s.counted).toBe(true);
    expect(s.streak).toBe(3);
  });

  it('ignores members without a birthday and marks a refused device', () => {
    expect(applyPresencePing({ ok: false, reason: 'no_birthday' })).toBe(false);
    expect(usePresence.getState().blocked).toBe(false);
    expect(applyPresencePing({ ok: false, reason: 'device' })).toBe(false);
    expect(usePresence.getState().blocked).toBe(true);
    expect(applyPresencePing(null)).toBe(false);
  });
});
