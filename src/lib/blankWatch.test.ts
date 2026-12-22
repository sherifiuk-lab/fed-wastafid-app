import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BLANK_BOX_ID, blankArea, describeBlank, isBlank, watchForBlankScreen } from './blankWatch';

vi.mock('./errorLog', () => ({ reportClientError: vi.fn(() => Promise.resolve()) }));
import { reportClientError } from './errorLog';

const details = () => ({ ready: false, signedIn: true, serviceWorker: true });

describe('isBlank', () => {
  it('spots an empty or invisible root', () => {
    const root = document.createElement('div');
    expect(isBlank(root)).toBe(true);
    root.innerHTML = '<div><div>  </div></div>';
    expect(isBlank(root)).toBe(true);
  });
  it('leaves a drawn page alone', () => {
    const root = document.createElement('div');
    root.innerHTML = '<header>فيد واستفيد</header>';
    expect(isBlank(root)).toBe(false);
    root.innerHTML = '<div><svg></svg></div>';
    expect(isBlank(root)).toBe(false);
  });
  it('ignores the root the old-browser notice hid', () => {
    const root = document.createElement('div');
    root.style.display = 'none';
    expect(isBlank(root)).toBe(false);
  });
});

describe('blankArea', () => {
  it('tells a white page under the header from a white screen', () => {
    const root = document.createElement('div');
    expect(blankArea(root)).toBe('screen');
    root.innerHTML = '<header>فيد واستفيد</header><main></main>';
    expect(blankArea(root)).toBe('page');
    root.innerHTML = '<header>فيد واستفيد</header><main><p>شجرتي</p></main>';
    expect(blankArea(root)).toBeNull();
  });
});

describe('describeBlank', () => {
  it('reports the app state but never the address query (phones)', () => {
    const e = describeBlank({
      ...details(),
      area: 'page',
      hash: '#/tree?r=01012345678',
      online: true,
    });
    expect(e.message).toBe(
      'Blank screen (area=page ready=false signedIn=true online=true sw=true)',
    );
    expect(e.message).not.toContain('010');
  });
});

describe('watchForBlankScreen', () => {
  let root: HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers();
    root = document.createElement('div');
    document.body.appendChild(root);
    vi.mocked(reportClientError).mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('shows «حاول تاني» and reports once after a white screen that lasts', () => {
    const stop = watchForBlankScreen(root, details);
    vi.advanceTimersByTime(8_000);
    expect(document.getElementById(BLANK_BOX_ID)).toBeNull(); // one empty check is not enough
    vi.advanceTimersByTime(4_000);
    expect(document.getElementById(BLANK_BOX_ID)).not.toBeNull();
    vi.advanceTimersByTime(12_000);
    expect(reportClientError).toHaveBeenCalledTimes(1);
    stop();
  });

  it('also catches a white page under the header', () => {
    root.innerHTML = '<header>فيد واستفيد</header><main><div></div></main>';
    const stop = watchForBlankScreen(root, details);
    vi.advanceTimersByTime(12_000);
    expect(document.getElementById(BLANK_BOX_ID)).not.toBeNull();
    expect(reportClientError).toHaveBeenCalledTimes(1);
    stop();
  });

  it('stays quiet while the app draws, and clears once it does', () => {
    root.innerHTML = '<p>الرئيسية</p>';
    const stop = watchForBlankScreen(root, details);
    vi.advanceTimersByTime(20_000);
    expect(document.getElementById(BLANK_BOX_ID)).toBeNull();
    root.innerHTML = '';
    vi.advanceTimersByTime(8_000);
    expect(document.getElementById(BLANK_BOX_ID)).not.toBeNull();
    root.innerHTML = '<p>الرئيسية</p>';
    vi.advanceTimersByTime(4_000);
    expect(document.getElementById(BLANK_BOX_ID)).toBeNull();
    expect(reportClientError).toHaveBeenCalledTimes(1);
    stop();
  });
});
