import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Privacy Lock only opens with the PIN, and a reload does not get around it. */

const freshPage = async () => {
  vi.resetModules();
  return (await import('@/stores/useSettingsStore')).useSettingsStore;
};

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Privacy Lock', () => {
  it('stays locked on a wrong PIN and opens on the right one', async () => {
    const store = await freshPage();
    expect(await store.getState().enablePrivacyLock('4821')).toBe(true);
    store.getState().lock();
    expect((await store.getState().unlock('0000')).ok).toBe(false);
    expect(store.getState().isLocked).toBe(true);
    expect((await store.getState().unlock('4821')).ok).toBe(true);
    expect(store.getState().isLocked).toBe(false);
  });

  it('is still locked after a reload, and cannot be switched off while locked', async () => {
    const store = await freshPage();
    await store.getState().enablePrivacyLock('4821');
    store.getState().lock();
    const reloaded = await freshPage();
    expect(reloaded.getState().isLocked).toBe(true);
    reloaded.getState().disablePrivacyLock();
    expect(reloaded.getState()).toMatchObject({ isLocked: true, privacyLock: true });
  });

  it('starts locked when the auto-lock time passed while Ping was closed', async () => {
    const store = await freshPage();
    await store.getState().enablePrivacyLock('4821');
    expect((await freshPage()).getState().isLocked).toBe(false);
    localStorage.setItem('ping-last-active', String(Date.now() - 16 * 60_000));
    expect((await freshPage()).getState().isLocked).toBe(true);
  });

  it('makes guessing wait after five wrong PINs, even for the right one', async () => {
    const store = await freshPage();
    await store.getState().enablePrivacyLock('4821');
    store.getState().lock();
    for (let i = 0; i < 5; i++) await store.getState().unlock('0000');
    expect((await store.getState().unlock('4821')).ok).toBe(false);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
    expect((await store.getState().unlock('4821')).ok).toBe(true);
  }, 20_000);

  it('never stores the PIN itself', async () => {
    const store = await freshPage();
    await store.getState().enablePrivacyLock('48213957');
    expect(JSON.stringify({ ...localStorage })).not.toContain('48213957');
  });

  it('turns an old PIN-less lock off and says a PIN is needed', async () => {
    localStorage.setItem('ping-settings', JSON.stringify({ state: { privacyLock: true, autoLockMinutes: 5 }, version: 0 }));
    const store = await freshPage();
    expect(store.getState()).toMatchObject({ privacyLock: false, isLocked: false, privacyLockNeedsPin: true, autoLockMinutes: 5 });
  });
});
