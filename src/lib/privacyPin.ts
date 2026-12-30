/**
 * The Privacy Lock PIN, for this browser only.
 *
 * Only a salted, slow hash is stored. The lock state lives in the same record, so
 * reloading or opening a second tab does not get around it. This keeps out someone
 * at the screen; it does not encrypt what the browser stores.
 */

export const PIN_STORAGE_KEY = 'ping-privacy-pin';
const ACTIVITY_KEY = 'ping-last-active';
const ITERATIONS = 600_000;
const FREE_ATTEMPTS = 5;
const MAX_WAIT_MS = 15 * 60_000;

export const PIN_PATTERN = /^\d{4,8}$/;

interface PinRecord {
  salt: string;
  hash: string;
  iterations: number;
  locked: boolean;
  failures: number;
  retryAt: number;
}

/** `retryAt` is set while too many wrong PINs have been tried. */
export type PinCheck = { ok: true } | { ok: false; retryAt: number };

function load(): PinRecord | null {
  try {
    const record = JSON.parse(localStorage.getItem(PIN_STORAGE_KEY) ?? 'null');
    return record && typeof record.hash === 'string' ? (record as PinRecord) : null;
  } catch {
    return null;
  }
}

function save(record: PinRecord): boolean {
  try {
    localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16)));

async function derive(pin: string, salt: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt), iterations }, key, 256);
  return toHex(new Uint8Array(bits));
}

export function pinState(): { enabled: boolean; locked: boolean; retryAt: number } {
  const record = load();
  return { enabled: record !== null, locked: record?.locked ?? false, retryAt: record?.retryAt ?? 0 };
}

export async function createPin(pin: string): Promise<boolean> {
  if (!PIN_PATTERN.test(pin)) return false;
  try {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await derive(pin, salt, ITERATIONS);
    noteActivity();
    return save({ salt, hash, iterations: ITERATIONS, locked: false, failures: 0, retryAt: 0 });
  } catch {
    return false;
  }
}

export function forgetPin(): void {
  try { localStorage.removeItem(PIN_STORAGE_KEY); } catch { /* storage unavailable */ }
}

export function markLocked(): void {
  const record = load();
  if (record && !record.locked) save({ ...record, locked: true });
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

  if ((await derive(pin, record.salt, record.iterations)) !== record.hash) return { ok: false, retryAt };
  noteActivity();
  save({ ...record, locked: false, failures: 0, retryAt: 0 });
  return { ok: true };
}

/** Activity is shared between tabs, so using one tab keeps the others unlocked. */
export function noteActivity(): void {
  try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())); } catch { /* storage unavailable */ }
}

export function lastActivity(): number {
  try { return Number(localStorage.getItem(ACTIVITY_KEY)) || 0; } catch { return 0; }
}

/** Whether the auto-lock time ran out while Ping was closed. */
export function shouldStartLocked(autoLockMinutes: number): boolean {
  return Date.now() - lastActivity() >= autoLockMinutes * 60_000;
}
