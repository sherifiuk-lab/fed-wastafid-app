import { describe, expect, it } from 'vitest';
import { clock } from '@/lib/wheel';
import { firstTrim, isWhole, moveTrim } from './trim';

describe('the part of a video', () => {
  it('starts as the first minute, or all of a short one', () => {
    expect(firstTrim(252)).toEqual({ start: 0, end: 60 });
    expect(firstTrim(20)).toEqual({ start: 0, end: 20 });
  });
  it('never gets longer than a minute: the other end follows', () => {
    expect(moveTrim({ start: 0, end: 60 }, 'end', 118, 252)).toEqual({ start: 58, end: 118 });
    expect(moveTrim({ start: 100, end: 160 }, 'start', 70, 252)).toEqual({ start: 70, end: 130 });
  });
  it('never gets shorter than a second', () => {
    expect(moveTrim({ start: 0, end: 10 }, 'start', 30, 40)).toEqual({ start: 30, end: 31 });
    expect(moveTrim({ start: 5, end: 10 }, 'end', 0, 40)).toEqual({ start: 0, end: 1 });
  });
  it('moves whole, inside the video', () => {
    expect(moveTrim({ start: 0, end: 48 }, 'both', 70, 252)).toEqual({ start: 70, end: 118 });
    expect(moveTrim({ start: 0, end: 48 }, 'both', 900, 252)).toEqual({ start: 204, end: 252 });
    expect(moveTrim({ start: 9, end: 48 }, 'both', -5, 252)).toEqual({ start: 0, end: 39 });
  });
  it('copes with a video shorter than a second', () => {
    expect(moveTrim({ start: 0, end: 0.5 }, 'start', 0.4, 0.5)).toEqual({ start: 0, end: 0.5 });
  });
  it('writes times like a player', () => {
    expect([clock(252), clock(58.6), clock(0)]).toEqual(['4:12', '0:59', '0:00']);
  });
  it('knows when nothing was cut', () => {
    expect(isWhole({ start: 0, end: 20 }, 20)).toBe(true);
    expect(isWhole({ start: 0, end: 60 }, 61)).toBe(false);
  });
});
