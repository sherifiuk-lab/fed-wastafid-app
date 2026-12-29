import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createRecorder } from './clips';

class FakeRecorder {
  static all: FakeRecorder[] = [];
  static isTypeSupported = (x: string) => x === 'video/webm';
  state = 'inactive';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor() {
    FakeRecorder.all.push(this);
  }
  start() {
    this.state = 'recording';
  }
  give(bytes: number) {
    this.ondataavailable?.({ data: new Blob(['x'.repeat(bytes)]) });
  }
  /** Like the browser: what is left comes out after stop(), then «stop». */
  stop() {
    this.state = 'inactive';
    setTimeout(() => {
      this.give(1);
      this.onstop?.();
    }, 0);
  }
}

beforeEach(() => {
  FakeRecorder.all = [];
  vi.useFakeTimers();
  vi.stubGlobal('MediaRecorder', FakeRecorder);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('a new piece starts at the size limit, and the last one is kept at the end', () => {
  const saved: number[] = [];
  const rec = createRecorder((b) => saved.push(b.size), 100);
  rec.start({} as MediaStream);
  FakeRecorder.all[0]?.give(60);
  vi.advanceTimersByTime(6000);
  expect(FakeRecorder.all).toHaveLength(1);
  FakeRecorder.all[0]?.give(50);
  expect(FakeRecorder.all).toHaveLength(2);
  vi.advanceTimersByTime(6000);
  expect(saved).toEqual([111]);
  FakeRecorder.all[1]?.give(30);
  rec.stop();
  vi.advanceTimersByTime(10);
  expect(saved).toEqual([111, 31]);
});

test('a piece of a moment is dropped', () => {
  const save = vi.fn();
  const rec = createRecorder(save, 100);
  rec.start({} as MediaStream);
  FakeRecorder.all[0]?.give(10);
  vi.advanceTimersByTime(2000);
  rec.stop();
  vi.advanceTimersByTime(10);
  expect(save).not.toHaveBeenCalled();
});
