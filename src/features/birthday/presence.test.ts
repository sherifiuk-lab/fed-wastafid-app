import { afterEach, describe, expect, it } from 'vitest';
import { resetPresence, selectSeconds, usePresence } from './presence';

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
