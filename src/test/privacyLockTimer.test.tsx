import { webcrypto } from 'node:crypto';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { useSettingsStore } from '@/stores/useSettingsStore';

/** Ping locks after the chosen time without activity, whichever page is open. */

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Privacy Lock timer', () => {
  it('locks Ping while the docs page is open', async () => {
    await useSettingsStore.getState().enablePrivacyLock('4821');
    useSettingsStore.getState().setAutoLockMinutes(5);
    window.history.pushState({}, '', '/docs');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    render(<App />);
    act(() => { vi.advanceTimersByTime(4 * 60_000); });
    expect(useSettingsStore.getState().isLocked).toBe(false);
    act(() => { vi.advanceTimersByTime(61_000); });
    expect(useSettingsStore.getState().isLocked).toBe(true);
  });
});
