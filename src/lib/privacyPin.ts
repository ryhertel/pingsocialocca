/**
 * Privacy Lock, for this browser only.
 *
 * While it is on, everything private that Ping stores here is encrypted with a key
 * derived from the PIN. The key is kept in memory and nowhere else, so deleting or
 * editing the PIN record makes the stored data unreadable instead of opening it, and
 * every page load asks for the PIN again.
 *
 * A short PIN is still a short PIN: someone who copies the encrypted data off this
 * computer can try every combination, and the slow derivation only delays them.
 */

export const PIN_STORAGE_KEY = 'ping-privacy-pin';
const ACTIVITY_KEY = 'ping-last-active';
const ITERATIONS = 600_000;
const FREE_ATTEMPTS = 5;
const MAX_WAIT_MS = 15 * 60_000;
const SEALED_PREFIX = 'sealed:';
const CHECK_TEXT = 'ping';

/** Everything the lock protects. Values under these keys go through the functions below. */
export const CHAT_KEY = 'ping-chat-messages';
export const CHANNEL_KEY = 'ping-channel-key';
export const CREDENTIALS_KEY = 'ping-channel-credentials';
/** Lives in sessionStorage; the others live in localStorage. */
export const SECRET_KEY = 'ping-ingest-secret';
/** Always stored while the lock is on, so there is encrypted data to lock even without a channel. */
export const BRIDGE_KEY = 'ping-bridge-url';
const PRIVATE_KEYS = [CHAT_KEY, CHANNEL_KEY, CREDENTIALS_KEY, SECRET_KEY, BRIDGE_KEY];

export const PIN_PATTERN = /^\d{4,8}$/;

interface PinRecord {
  salt: string;
  iterations: number;
  /** Known text encrypted with the PIN's key; only the right PIN decrypts it. */
  check?: string;
  /** Set by versions that did not encrypt. Replaced at the next unlock. */
  hash?: string;
  lockedAt?: number;
  failures: number;
  retryAt: number;
}

interface Vault {
  key: CryptoKey;
  salt: string;
  openedAt: number;
}

/** `retryAt` is set while too many wrong PINs have been tried. */
export type PinCheck = { ok: true } | { ok: false; retryAt: number };

/** The open lock. Null while locked, and while Privacy Lock is off. */
let vault: Vault | null = null;

const area = (key: string): Storage => (key === SECRET_KEY ? sessionStorage : localStorage);
const isSealed = (value: string | null) => value?.startsWith(SEALED_PREFIX) ?? false;

function put(key: string, value: string | null) {
  if (value === null) area(key).removeItem(key);
  else area(key).setItem(key, value);
}

function load(): PinRecord | null {
  try {
    const record = JSON.parse(localStorage.getItem(PIN_STORAGE_KEY) ?? 'null');
    const valid = record && typeof record.salt === 'string' && (record.check || record.hash);
    return valid ? (record as PinRecord) : null;
  } catch {
    return null;
  }
}

/**
 * Whether Privacy Lock is on. Encrypted data counts as well as the PIN record, so
 * deleting or damaging the record leaves Ping locked instead of opening it.
 * SECRET_KEY is left out: a tab can keep an encrypted one after another turns the lock off.
 */
function lockOn(): boolean {
  if (load()) return true;
  try {
    return PRIVATE_KEYS.some((key) => key !== SECRET_KEY && isSealed(area(key).getItem(key)));
  } catch {
    return false;
  }
}

function save(record: PinRecord) {
  try { localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(record)); } catch { /* storage unavailable */ }
}

// ---------------------------------------------------------------- encryption

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));
const toBase64 = (bytes: Uint8Array) => {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
};
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

const pbkdf2 = (salt: string, iterations: number) => ({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations });
const importPin = (pin: string) =>
  crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits', 'deriveKey']);

async function deriveKey(pin: string, salt: string, iterations: number): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    pbkdf2(salt, iterations), await importPin(pin), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

/** `name` is bound to the value, so one stored value cannot stand in for another. */
async function seal(key: CryptoKey, name: string, text: string): Promise<string> {
  const encoder = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(name) }, key, encoder.encode(text)),
  );
  const joined = new Uint8Array(iv.length + data.length);
  joined.set(iv);
  joined.set(data, iv.length);
  return SEALED_PREFIX + toBase64(joined);
}

async function unseal(key: CryptoKey, name: string, sealed: string): Promise<string | null> {
  try {
    const joined = fromBase64(sealed.slice(SEALED_PREFIX.length));
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: joined.slice(0, 12), additionalData: new TextEncoder().encode(name) }, key, joined.slice(12),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ private storage

/** A stored value while Privacy Lock is off; null when it is on. See openStored. */
export function readStored(key: string): string | null {
  try {
    const value = area(key).getItem(key);
    return lockOn() || isSealed(value) ? null : value;
  } catch {
    return null;
  }
}

/** A stored value, decrypted. Null while locked. */
export async function openStored(key: string): Promise<string | null> {
  if (!vault) return readStored(key);
  try {
    const value = area(key).getItem(key);
    return value !== null && isSealed(value) ? await unseal(vault.key, key, value) : value;
  } catch {
    return null;
  }
}

/** Store a value, encrypted when Privacy Lock is on. Does nothing while locked. */
export function writeStored(key: string, value: string): void {
  if (vault) {
    enqueue(key, value, vault);
    return;
  }
  try {
    if (lockOn() || isSealed(area(key).getItem(key))) return;
    put(key, value);
  } catch { /* storage unavailable */ }
}

export function removeStored(key: string): void {
  if (vault) {
    enqueue(key, null, vault);
    return;
  }
  try { put(key, null); } catch { /* storage unavailable */ }
}

// Encrypting is asynchronous, so writes go through one queue to land in order.
const queued = new Map<string, { value: string | null; by: Vault }>();
let writing: Promise<void> | null = null;

function enqueue(key: string, value: string | null, by: Vault) {
  queued.set(key, { value, by });
  if (!writing) writing = drain();
}

async function drain(): Promise<void> {
  await null; // let `writing` be assigned first
  while (queued.size > 0) {
    const [key, { value, by }] = queued.entries().next().value!;
    queued.delete(key);
    try {
      const sealed = value === null ? null : await seal(by.key, key, value);
      // Turned off or erased in the meantime: this key no longer opens anything.
      if (load()?.salt === by.salt) put(key, sealed);
    } catch { /* storage unavailable or full */ }
  }
  writing = null;
}

/** Wait until everything written so far is stored. */
export async function flushStored(): Promise<void> {
  while (writing) await writing;
}

const snapshot = () => PRIVATE_KEYS.map((key) => area(key).getItem(key));
const unchanged = (before: (string | null)[]) => snapshot().every((value, i) => value === before[i]);

/** Start a new PIN record and encrypt what is stored, all or nothing. */
async function sealEverything(pin: string): Promise<boolean> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await deriveKey(pin, salt, ITERATIONS);
  const record: PinRecord = {
    salt, iterations: ITERATIONS, check: await seal(key, PIN_STORAGE_KEY, CHECK_TEXT), failures: 0, retryAt: 0,
  };
  for (;;) {
    const before = snapshot();
    const after = await Promise.all(
      before.map((value, i) => (value === null || isSealed(value) ? value : seal(key, PRIVATE_KEYS[i], value))),
    );
    if (!unchanged(before)) continue; // something was written while encrypting
    const previous = localStorage.getItem(PIN_STORAGE_KEY);
    try {
      localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(record));
      PRIVATE_KEYS.forEach((name, i) => put(name, after[i]));
    } catch {
      PRIVATE_KEYS.forEach((name) => put(name, null));
      PRIVATE_KEYS.forEach((name, i) => put(name, before[i]));
      put(PIN_STORAGE_KEY, previous);
      return false;
    }
    vault = { key, salt, openedAt: Date.now() };
    return true;
  }
}

// ------------------------------------------------------------------ the lock

interface PrivateState {
  /** Drop private data from memory. */
  hide: () => void;
  /** Load it back from storage, after the right PIN. */
  restore: () => Promise<void>;
}
const privateStates: PrivateState[] = [];

/** Stores holding private data register here, so locking clears their memory too. */
export function onPrivacyLock(state: PrivateState): void {
  privateStates.push(state);
}

/** `broken` means the PIN record is gone: no PIN can open the data, only erasing is left. */
export function pinState(): { enabled: boolean; locked: boolean; broken: boolean; retryAt: number } {
  const record = load();
  const enabled = lockOn();
  return { enabled, locked: enabled && vault === null, broken: enabled && !record, retryAt: record?.retryAt ?? 0 };
}

/** Whether another tab locked Ping, or the PIN record changed or vanished, since this one was opened. */
export function lockedElsewhere(): boolean {
  const record = load();
  if (!record) return lockOn();
  return !vault || vault.salt !== record.salt || (record.lockedAt ?? 0) > vault.openedAt;
}

export async function createPin(pin: string): Promise<boolean> {
  if (!PIN_PATTERN.test(pin) || lockOn()) return false;
  try {
    if (!(await sealEverything(pin))) return false;
    noteActivity();
    return true;
  } catch {
    return false;
  }
}

/** Turn the lock off and store everything unencrypted again. Needs the lock to be open. */
export async function removePin(): Promise<boolean> {
  const by = vault;
  if (!by) return false;
  try {
    for (;;) {
      await flushStored();
      const before = snapshot();
      const plain = await Promise.all(
        before.map((value, i) => (value !== null && isSealed(value) ? unseal(by.key, PRIVATE_KEYS[i], value) : value)),
      );
      if (vault !== by) return false; // locked while decrypting
      if (writing || !unchanged(before)) continue;
      // The record goes last: without it, a tab opening now could not open sealed data.
      PRIVATE_KEYS.forEach((key, i) => put(key, plain[i]));
      put(PIN_STORAGE_KEY, null);
      vault = null;
      return true;
    }
  } catch {
    return false;
  }
}

/** Another tab turned the lock off. */
export function forgetKey(): void {
  vault = null;
}

/** Forget the key and everything it protects. `announce` locks the other tabs too. */
export function closeLock(announce: boolean): void {
  const record = load();
  vault = null;
  if (announce && record) save({ ...record, lockedAt: Date.now() });
  try {
    // Turned on from another tab, which could not encrypt this tab's own storage.
    if (record?.check && !isSealed(sessionStorage.getItem(SECRET_KEY))) sessionStorage.removeItem(SECRET_KEY);
  } catch { /* storage unavailable */ }
  for (const state of privateStates) state.hide();
}

/** Without the PIN the only way back in is to erase what the lock protects. */
export function eraseEverything(): void {
  vault = null;
  queued.clear();
  try {
    for (const key of PRIVATE_KEYS) put(key, null);
    put(PIN_STORAGE_KEY, null);
  } catch { /* storage unavailable */ }
}

async function openWith(pin: string, record: PinRecord): Promise<boolean> {
  if (record.check) {
    const key = await deriveKey(pin, record.salt, record.iterations);
    if ((await unseal(key, PIN_STORAGE_KEY, record.check)) !== CHECK_TEXT) return false;
    const current = load();
    if (current?.salt !== record.salt) return false;
    save({ ...current, failures: 0, retryAt: 0 });
    vault = { key, salt: record.salt, openedAt: Date.now() };
    return true;
  }
  const bits = await crypto.subtle.deriveBits(pbkdf2(record.salt, record.iterations), await importPin(pin), 256);
  return toHex(new Uint8Array(bits)) === record.hash && sealEverything(pin);
}

export async function checkPin(pin: string): Promise<PinCheck> {
  const record = load();
  if (!record) return { ok: false, retryAt: 0 };
  if (Date.now() < record.retryAt) return { ok: false, retryAt: record.retryAt };

  // Count the attempt before checking it, so a reload midway does not make it free.
  const failures = record.failures + 1;
  const over = failures - FREE_ATTEMPTS;
  const retryAt = over >= 0 ? Date.now() + Math.min(MAX_WAIT_MS, 30_000 * 2 ** over) : 0;
  save({ ...record, failures, retryAt });

  if (!(await openWith(pin, record).catch(() => false))) return { ok: false, retryAt };
  noteActivity();
  await Promise.all(privateStates.map((state) => state.restore()));
  return { ok: true };
}

/** Activity is shared between tabs, so using one tab keeps the others unlocked. */
export function noteActivity(): void {
  try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())); } catch { /* storage unavailable */ }
}

export function lastActivity(): number {
  try { return Number(localStorage.getItem(ACTIVITY_KEY)) || 0; } catch { return 0; }
}

// The lock was turned off from another tab, so this tab's encrypted secret has no key any more.
try {
  if (!lockOn() && isSealed(sessionStorage.getItem(SECRET_KEY))) sessionStorage.removeItem(SECRET_KEY);
} catch { /* storage unavailable */ }
