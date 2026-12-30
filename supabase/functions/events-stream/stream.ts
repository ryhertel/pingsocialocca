/**
 * Token checks and polling for events-stream, kept free of Deno APIs so they
 * can be tested from src/test.
 */

export interface StreamConfig {
  url: string;
  key: string;
}

/** `unknown` means the database could not answer: send nothing, but keep the stream. */
export type TokenCheck = 'current' | 'revoked' | 'unknown';

type Fetch = typeof fetch;

const HASH_REGEX = /^[0-9a-f]{64}$/;

/** Constant-time compare of two SHA-256 hex digests. */
function digestsEqual(a: string, b: string): boolean {
  if (!HASH_REGEX.test(a) || !HASH_REGEX.test(b)) return false;
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function authHeaders(config: StreamConfig): Record<string, string> {
  return { apikey: config.key, Authorization: `Bearer ${config.key}` };
}

/** Compare the hash of the caller's token with the one stored for the channel right now. */
export async function checkReadToken(
  config: StreamConfig,
  channelKey: string,
  tokenHash: string,
  doFetch: Fetch = fetch,
): Promise<TokenCheck> {
  try {
    const res = await doFetch(
      `${config.url}/rest/v1/ping_channels?channel_key=eq.${channelKey}&select=read_token_hash`,
      { headers: authHeaders(config) },
    );
    if (!res.ok) return 'unknown';
    const channels = await res.json();
    if (!Array.isArray(channels)) return 'unknown';
    if (channels.length === 0) return 'revoked';
    return digestsEqual(tokenHash, String(channels[0].read_token_hash)) ? 'current' : 'revoked';
  } catch {
    return 'unknown';
  }
}

export interface PollResult {
  revoked: boolean;
  rows: Record<string, unknown>[];
}

/**
 * Fetch events newer than `lastSeen`, then confirm the token is still the
 * channel's current one before handing any over. The check comes after the
 * fetch so a rotation in between is caught, and is skipped when there is nothing
 * to deliver so an idle stream costs no extra query.
 */
export async function pollEvents(
  config: StreamConfig,
  channelKey: string,
  tokenHash: string,
  lastSeen: number,
  doFetch: Fetch = fetch,
): Promise<PollResult> {
  const nothing: PollResult = { revoked: false, rows: [] };
  let rows: Record<string, unknown>[];
  try {
    const res = await doFetch(
      `${config.url}/rest/v1/ping_events?channel_key=eq.${channelKey}&received_at=gt.${lastSeen}&order=received_at.asc&limit=50`,
      { headers: authHeaders(config) },
    );
    if (!res.ok) return nothing;
    rows = await res.json();
  } catch {
    return nothing;
  }
  if (!Array.isArray(rows) || rows.length === 0) return nothing;

  const check = await checkReadToken(config, channelKey, tokenHash, doFetch);
  if (check === 'revoked') return { revoked: true, rows: [] };
  return check === 'current' ? { revoked: false, rows } : nothing;
}
