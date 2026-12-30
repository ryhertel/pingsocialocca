import { describe, expect, it, vi } from 'vitest';
import { checkReadToken, pollEvents } from '../../supabase/functions/events-stream/stream';

/** Rotating a channel's read token must cut off streams that are already open. */

const config = { url: 'https://db.example.co', key: 'service-key' };
const CHANNEL = '0123456789abcdef0123456789abcdef';
const MINE = 'a'.repeat(64);
const ROTATED = 'b'.repeat(64);
const row = { id: '1', title: 'Private', received_at: 10 };

function database(storedHash: string | null, rows: unknown[], channelsUp = true) {
  return vi.fn(async (url: string) => {
    if (url.includes('/ping_events')) return { ok: true, json: async () => rows } as Response;
    return { ok: channelsUp, json: async () => (storedHash ? [{ read_token_hash: storedHash }] : []) } as Response;
  });
}
const poll = (db: ReturnType<typeof database>) => pollEvents(config, CHANNEL, MINE, 0, db as unknown as typeof fetch);

describe('events-stream token checks', () => {
  it('delivers events while the token is current', async () => {
    expect(await poll(database(MINE, [row]))).toEqual({ revoked: false, rows: [row] });
  });

  it('ends the stream without delivering anything once the token was rotated', async () => {
    expect(await poll(database(ROTATED, [row]))).toEqual({ revoked: true, rows: [] });
  });

  it('ends the stream when the channel is gone', async () => {
    expect(await poll(database(null, [row]))).toEqual({ revoked: true, rows: [] });
  });

  it('holds events back when the token cannot be checked', async () => {
    expect(await poll(database(MINE, [row], false))).toEqual({ revoked: false, rows: [] });
  });

  it('never accepts a malformed stored hash', async () => {
    const db = database('', [row]) as unknown as typeof fetch;
    expect(await checkReadToken(config, CHANNEL, '', db)).toBe('revoked');
    expect(await checkReadToken(config, CHANNEL, MINE, database('xyz', []) as unknown as typeof fetch)).toBe('revoked');
  });
});
