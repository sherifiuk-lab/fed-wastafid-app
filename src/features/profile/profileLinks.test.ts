import { describe, expect, it } from 'vitest';
import { cleanLinks, normalizeEgPhone, normalizeLink } from './profileLinks';

describe('profile links', () => {
  it('adds https and rejects junk', () => {
    expect(normalizeLink('facebook.com/abc')).toBe('https://facebook.com/abc');
    expect(normalizeLink('http://x.com/a')).toBe('https://x.com/a');
    expect(normalizeLink('hello')).toBe('');
    expect(normalizeLink('  ')).toBe('');
  });
  it('dedupes and caps at four', () => {
    const l = cleanLinks(['a.com', 'a.com', 'b.com', 'c.com', 'd.com', 'e.com', 'x']);
    expect(l).toEqual(['https://a.com/', 'https://b.com/', 'https://c.com/', 'https://d.com/']);
  });
  it('normalises Egyptian numbers', () => {
    expect(normalizeEgPhone('+20 100 123 4567')).toBe('01001234567');
    expect(normalizeEgPhone('')).toBe('');
    expect(normalizeEgPhone('123')).toBeNull();
  });
});
