import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { CORS_HEADERS, jsonError, jsonSuccess } from '../_shared/http.ts';

const SIGNED_URL_TTL_SECONDS = 300;
const RATE_LIMIT_PER_MINUTE = 10;
const RATE_LIMIT_WINDOW_SECONDS = 60;
const SHARE_TOKEN_REGEX = /^[A-Za-z0-9_-]{32}$/;

const SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};

const RequestSchema = z.object({
  share_token: z.string().optional(),
  token: z.string().optional(),
});

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(async (req: Request) => {
  const requestId = crypto.randomUUID();

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonError(
      'INVALID_ARGUMENT',
      'Only POST requests are supported.',
      405,
      requestId,
      false,
      SECURITY_HEADERS,
    );
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonError(
      'TEMPORARILY_UNAVAILABLE',
      'Service is not ready.',
      503,
      requestId,
      true,
      SECURITY_HEADERS,
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError(
      'INVALID_ARGUMENT',
      'Malformed JSON body.',
      400,
      requestId,
      false,
      SECURITY_HEADERS,
    );
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      'INVALID_ARGUMENT',
      'Invalid request payload.',
      400,
      requestId,
      false,
      SECURITY_HEADERS,
    );
  }

  const shareToken = (parsed.data.share_token ?? parsed.data.token ?? '').trim();
  if (!SHARE_TOKEN_REGEX.test(shareToken)) {
    return jsonError(
      'BILL_NOT_FOUND',
      'Bill not found.',
      404,
      requestId,
      false,
      SECURITY_HEADERS,
    );
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  // Enforce 10 req/min rate limit per SHA-256 token hash (raw token is never stored or logged)
  const tokenHashHex = await sha256Hex(shareToken);
  const { data: rateLimitData, error: rateLimitError } = await supabaseAdmin.rpc(
    'consume_public_bill_media_rate_limit',
    {
      p_token_hash_hex: tokenHashHex,
      p_limit: RATE_LIMIT_PER_MINUTE,
      p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
    },
  );

  if (rateLimitError || !rateLimitData || typeof rateLimitData !== 'object') {
    return jsonError(
      'TEMPORARILY_UNAVAILABLE',
      'Unable to verify request quota.',
      503,
      requestId,
      true,
      SECURITY_HEADERS,
    );
  }

  const rateLimit = rateLimitData as {
    allowed?: boolean;
    retry_after_seconds?: number;
  };

  if (!rateLimit.allowed) {
    const retryAfter = Math.max(1, Number(rateLimit.retry_after_seconds ?? RATE_LIMIT_WINDOW_SECONDS));
    return jsonError(
      'RATE_LIMITED',
      'Too many media requests. Try again shortly.',
      429,
      requestId,
      true,
      {
        ...SECURITY_HEADERS,
        'Retry-After': String(retryAfter),
      },
    );
  }

  // Resolve public payout QRIS path server-side after validating share_enabled,
  // public_payout_info_enabled, and live method is_public = true
  const { data: resolvedData, error: resolveError } = await supabaseAdmin.rpc(
    'resolve_public_bill_qris_path',
    {
      p_share_token: shareToken,
    },
  );

  if (resolveError || !resolvedData || typeof resolvedData !== 'object') {
    return jsonError(
      'TEMPORARILY_UNAVAILABLE',
      'Unable to verify bill media.',
      503,
      requestId,
      true,
      SECURITY_HEADERS,
    );
  }

  const resolved = resolvedData as {
    found?: boolean;
    qris_path?: string | null;
  };

  if (!resolved.found || typeof resolved.qris_path !== 'string' || resolved.qris_path.length === 0) {
    return jsonError(
      'BILL_NOT_FOUND',
      'Bill not found.',
      404,
      requestId,
      false,
      SECURITY_HEADERS,
    );
  }

  const { data: signedData, error: signError } = await supabaseAdmin.storage
    .from('payout-qris')
    .createSignedUrl(resolved.qris_path, SIGNED_URL_TTL_SECONDS);

  if (signError || !signedData?.signedUrl) {
    const errStatus = (signError as { statusCode?: string | number } | null)?.statusCode;
    const errMsg = (signError?.message ?? '').toLowerCase();
    if (errStatus === 404 || errStatus === '404' || errMsg.includes('not found')) {
      return jsonError(
        'BILL_NOT_FOUND',
        'Bill not found.',
        404,
        requestId,
        false,
        SECURITY_HEADERS,
      );
    }

    return jsonError(
      'TEMPORARILY_UNAVAILABLE',
      'Unable to generate QRIS media link.',
      503,
      requestId,
      true,
      SECURITY_HEADERS,
    );
  }

  return jsonSuccess(
    {
      signed_url: signedData.signedUrl,
      expires_in: SIGNED_URL_TTL_SECONDS,
    },
    requestId,
    200,
    SECURITY_HEADERS,
  );
});
