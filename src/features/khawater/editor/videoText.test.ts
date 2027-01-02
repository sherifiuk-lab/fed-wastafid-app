import { describe, expect, it } from 'vitest';
import { inkOn, wrapLines } from './videoText';

const perLetter = (s: string) => s.length;

describe('words on a video', () => {
  it('keeps the written lines and breaks the long ones between words', () => {
    expect(wrapLines('أجمل صباح\nمن أسيوط', 20, perLetter)).toEqual(['أجمل صباح', 'من أسيوط']);
    expect(wrapLines('one two three', 8, perLetter)).toEqual(['one two', 'three']);
  });
  it('never cuts a word', () => {
    expect(wrapLines('extraordinary day', 5, perLetter)).toEqual(['extraordinary', 'day']);
  });
  it('picks letters that read on the background', () => {
    expect(inkOn('#ffffff')).toBe('#111111');
    expect(inkOn('#111111')).toBe('#ffffff');
  });
});
