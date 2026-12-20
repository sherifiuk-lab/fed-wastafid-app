import { describe, expect, it } from 'vitest';
import { linkRoute, linkSearch } from './appLinks';

const ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

describe('shared links that open the app', () => {
  it('a shared post opens on the post, with its referral', () => {
    const url = `https://rontab.com/p/${ID}?r=gqq2xa&v=2`;
    expect(linkRoute(url)).toBe(`/khawater/${ID}`);
    expect(linkSearch(url)).toBe('?r=gqq2xa&v=2');
  });
  it('older links keep the route after «#»; the home page has none', () => {
    expect(linkRoute(`https://rontab.com/?r=x#/khawater/${ID}`)).toBe(`/khawater/${ID}`);
    expect(linkRoute('https://rontab.com/?r=x&ad=1')).toBe('');
    expect(linkRoute('https://rontab.com/p/nope')).toBe('');
    expect(linkRoute('not a url')).toBe('');
  });
});
