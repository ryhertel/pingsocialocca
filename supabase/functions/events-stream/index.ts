/**
 * events_stream — SSE stream of new events for an authorized channel.
 *
 * Auth via request headers (tokens never appear in the URL):
 *   GET /functions/v1/events-stream
 *   x-ping-channel-key: <channelKey>
 *   x-ping-read-token:  <readToken>
 *
 * Fix 1: Constant-time compare (no branching, 32-byte SHA-256 enforced at parse time)
 * Fix 2: Poll uses received_at > lastSeen, ordered by received_at ASC
 * Fix 3: Token in header, not query param — keeps it out of server logs & browser history
 * Fix 4: The token is checked again before any event is delivered, so rotating it
 *        cuts off streams that are already open (see stream.ts)
 *
 * Sends: event: ping\ndata: <json>\n\n
 * Keepalive: : keepalive\n\n every 15s
 */

import { checkReadToken, pollEvents } from './stream.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-ping-channel-key, x-ping-read-token',
};

const CHANNEL_KEY_REGEX = /^[0-9a-f]{32}$/;
const TOKEN_REGEX = /^[0-9a-f]{64}$/;

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ ok: false, error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Read credentials from headers — never from the URL.
  // This keeps them out of server access logs, browser history, and referrer headers.
  const channelKey = (req.headers.get('x-ping-channel-key') ?? '').toLowerCase();
  const readToken = (req.headers.get('x-ping-read-token') ?? '').toLowerCase();

  if (!CHANNEL_KEY_REGEX.test(channelKey)) {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid channel key' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  if (!TOKEN_REGEX.test(readToken)) {
    return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ ok: false, error: 'Server misconfigured' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Hash + validate token
  const config = { url: supabaseUrl, key: serviceKey };
  const tokenHash = await sha256Hex(readToken);
  if (await checkReadToken(config, channelKey, tokenHash) !== 'current') {
    return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // SSE stream
  let lastSeen = Date.now();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      const send = (data: string) => {
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          closed = true;
        }
      };

      // Initial keepalive
      send(': connected\n\n');

      const stop = () => {
        closed = true;
        clearInterval(pollInterval);
        clearInterval(keepaliveInterval);
        try { controller.close(); } catch { /* already closed */ }
      };

      let polling = false;
      const poll = async () => {
        if (closed || polling) return;
        polling = true;
        try {
          const { revoked, rows } = await pollEvents(config, channelKey, tokenHash, lastSeen);
          if (revoked) {
            stop();
            return;
          }
          for (const row of rows) {
            const event = {
              id: row.id,
              source: row.source,
              eventType: row.event_type,
              title: row.title,
              body: row.body ?? undefined,
              tags: row.tags ?? undefined,
              severity: row.severity,
              timestamp: Number(row.timestamp),
              receivedAt: Number(row.received_at),
            };
            send(`event: ping\ndata: ${JSON.stringify(event)}\n\n`);
            const ra = Number(row.received_at);
            if (ra > lastSeen) lastSeen = ra;
          }
        } finally {
          polling = false;
        }
      };

      // Poll loop: every 2s
      const pollInterval = setInterval(async () => {
        if (closed) {
          clearInterval(pollInterval);
          clearInterval(keepaliveInterval);
          return;
        }
        await poll();
      }, 2000);

      // Keepalive: every 15s
      const keepaliveInterval = setInterval(() => {
        if (closed) {
          clearInterval(pollInterval);
          clearInterval(keepaliveInterval);
          return;
        }
        send(': keepalive\n\n');
      }, 15000);

      // Listen for abort (client disconnect)
      req.signal.addEventListener('abort', stop);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
});
