import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Privacy Lock only opens with the PIN, and a reload does not get around it. */

const freshPage = async () => {
  vi.resetModules();
  return (await import('@/stores/useSettingsStore')).useSettingsStore;
};

const freshStores = async () => {
  const settings = await freshPage();
  const { usePingStore } = await import('@/stores/usePingStore');
  const { useIngestStore } = await import('@/stores/useIngestStore');
  const { flushStored } = await import('@/lib/privacyPin');
  return { settings, chat: usePingStore, ingest: useIngestStore, flushStored };
};

const stored = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
const message = (id: string, text: string) => ({ id, role: 'user' as const, text, revealedText: text, isRevealing: false, ts: 1 });
const channel = {
  channelKey: 'ab'.repeat(16), writeToken: 'write-token-1', readToken: 'read-token-1', emailAlias: 'alias-1',
};
const PRIVATE = ['a private note', channel.channelKey, channel.writeToken, channel.readToken, channel.emailAlias];

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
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
    expect(await reloaded.getState().disablePrivacyLock()).toBe(false);
    expect(reloaded.getState()).toMatchObject({ isLocked: true, privacyLock: true });
  });

  it('asks for the PIN on every load', async () => {
    const store = await freshPage();
    await store.getState().enablePrivacyLock('4821');
    expect(store.getState().isLocked).toBe(false);
    expect((await freshPage()).getState().isLocked).toBe(true);
  });

  it('stores chats and channel access encrypted, and the PIN brings them back after a reload', async () => {
    const before = await freshStores();
    before.chat.getState().addMessage(message('1', 'a private note'));
    before.ingest.getState().adoptChannel(channel);
    for (const text of PRIVATE) expect(stored()).toContain(text);

    await before.settings.getState().enablePrivacyLock('4821');
    before.chat.getState().addMessage(message('2', 'written later'));
    await before.flushStored();
    for (const text of [...PRIVATE, 'written later']) expect(stored()).not.toContain(text);

    const after = await freshStores();
    expect(after.chat.getState().messages).toEqual([]);
    expect(after.ingest.getState()).toMatchObject({ channelKey: '', writeToken: '', readToken: null });
    expect((await after.settings.getState().unlock('4821')).ok).toBe(true);
    expect(after.chat.getState().messages.map((m) => m.text)).toEqual(['a private note', 'written later']);
    expect(after.ingest.getState()).toMatchObject(channel);
  });

  it('reveals nothing when the PIN record is deleted', async () => {
    const before = await freshStores();
    before.chat.getState().addMessage(message('1', 'a private note'));
    before.ingest.getState().adoptChannel(channel);
    await before.settings.getState().enablePrivacyLock('4821');
    localStorage.removeItem('ping-privacy-pin');

    const after = await freshStores();
    expect(after.settings.getState()).toMatchObject({ isLocked: true, privacyLock: true });
    expect(after.chat.getState().messages).toEqual([]);
    expect(after.ingest.getState()).toMatchObject({ writeToken: '', readToken: null, emailAlias: '' });
    expect(after.ingest.getState().channelKey).not.toBe(channel.channelKey);
  });

  it.each([['deleted', null], ['damaged', '{}']])('stays locked when the PIN record is %s, until erased', async (_, value) => {
    const before = await freshPage();
    await before.getState().enablePrivacyLock('4821');
    if (value === null) localStorage.removeItem('ping-privacy-pin');
    else localStorage.setItem('ping-privacy-pin', value);

    const after = await freshPage();
    expect(after.getState()).toMatchObject({ isLocked: true, privacyLock: true });
    expect((await after.getState().unlock('4821')).ok).toBe(false);
    expect(await after.getState().enablePrivacyLock('1111')).toBe(false);
    expect(await after.getState().disablePrivacyLock()).toBe(false);
    expect((await freshPage()).getState().isLocked).toBe(true);

    (await import('@/lib/privacyPin')).eraseEverything();
    expect((await freshPage()).getState()).toMatchObject({ isLocked: false, privacyLock: false });
  });

  it('locks an open tab when the PIN record is deleted from another one', async () => {
    const store = await freshPage();
    await store.getState().enablePrivacyLock('4821');
    localStorage.removeItem('ping-privacy-pin');
    window.dispatchEvent(new StorageEvent('storage', { key: 'ping-privacy-pin' }));
    expect(store.getState().isLocked).toBe(true);
  });

  it('encrypts the bridge address, including one saved by an earlier version', async () => {
    const url = 'ws://127.0.0.1:4555/private';
    localStorage.setItem('ping-settings', JSON.stringify({ state: { bridgeUrl: url, theme: 'mint' }, version: 0 }));
    const before = await freshStores();
    expect(before.settings.getState().bridgeUrl).toBe(url);
    await before.settings.getState().enablePrivacyLock('4821');
    // As left by a lock that did not cover the address yet.
    localStorage.setItem('ping-settings', JSON.stringify({ state: { bridgeUrl: url, theme: 'mint' }, version: 0 }));
    localStorage.removeItem('ping-bridge-url');
    const after = await freshStores();
    expect(after.settings.getState().bridgeUrl).not.toBe(url);
    await after.settings.getState().unlock('4821');
    expect(after.settings.getState().bridgeUrl).toBe(url);
    await after.flushStored();
    expect(stored()).not.toContain(url);
    after.settings.getState().lock();
    expect(after.settings.getState().bridgeUrl).not.toBe(url);
    await after.settings.getState().unlock('4821');
    expect(await after.settings.getState().disablePrivacyLock()).toBe(true);
    expect((await freshPage()).getState().bridgeUrl).toBe(url);
  });

  it('clears private data from memory on lock and keeps what arrives meanwhile', async () => {
    const { settings, chat, ingest } = await freshStores();
    chat.getState().addMessage(message('1', 'a private note'));
    ingest.getState().adoptChannel(channel);
    await settings.getState().enablePrivacyLock('4821');
    settings.getState().lock();
    expect(chat.getState().messages).toEqual([]);
    expect(ingest.getState().writeToken).toBe('');
    chat.getState().addMessage(message('2', 'arrived while locked'));
    expect(stored()).not.toContain('arrived while locked');
    await settings.getState().unlock('4821');
    expect(chat.getState().messages.map((m) => m.id)).toEqual(['1', '2']);
    expect(ingest.getState()).toMatchObject(channel);
  });

  it('keeps everything when turned off', async () => {
    const before = await freshStores();
    before.chat.getState().addMessage(message('1', 'a private note'));
    before.ingest.getState().adoptChannel(channel);
    await before.settings.getState().enablePrivacyLock('4821');
    expect(await before.settings.getState().disablePrivacyLock()).toBe(true);
    const after = await freshStores();
    expect(after.settings.getState()).toMatchObject({ privacyLock: false, isLocked: false });
    expect(after.chat.getState().messages.map((m) => m.text)).toEqual(['a private note']);
    expect(after.ingest.getState()).toMatchObject(channel);
  });

  it('encrypts data saved by the earlier, unencrypted lock at the next unlock', async () => {
    const before = await freshStores();
    before.chat.getState().addMessage(message('1', 'a private note'));
    const salt = '00'.repeat(16);
    const pin = await webcrypto.subtle.importKey('raw', new TextEncoder().encode('4821'), 'PBKDF2', false, ['deriveBits']);
    const bits = await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16), iterations: 1000 }, pin, 256);
    const hash = Buffer.from(bits).toString('hex');
    localStorage.setItem('ping-privacy-pin', JSON.stringify({ salt, hash, iterations: 1000, locked: true, failures: 0, retryAt: 0 }));

    const after = await freshStores();
    expect(after.settings.getState().isLocked).toBe(true);
    expect(after.chat.getState().messages).toEqual([]);
    expect((await after.settings.getState().unlock('0000')).ok).toBe(false);
    expect((await after.settings.getState().unlock('4821')).ok).toBe(true);
    expect(after.chat.getState().messages.map((m) => m.text)).toEqual(['a private note']);
    await after.flushStored();
    expect(stored()).not.toContain('a private note');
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
