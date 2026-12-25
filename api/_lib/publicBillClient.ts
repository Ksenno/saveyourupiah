import {
  isValidShareTokenFormat,
  PublicBillProjection,
  PublicBillProjectionSchema,
} from './billCardHelpers.js';

export type PublicBillFetchResult =
  | { ok: true; data: PublicBillProjection }
  | { ok: false; reason: 'not_found' }
  | { ok: false; reason: 'upstream_error'; statusClass: string };

interface SupabaseEnvConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const RPC_TIMEOUT_MS = 6_000;

/**
 * Resolves ONLY the public Supabase URL and anon/publishable key.
 * NEVER uses SUPABASE_SERVICE_ROLE_KEY for public bill card or OG metadata reads.
 */
export function resolveSupabaseAnonConfig(
  env: Record<string, string | undefined> = process.env,
): SupabaseEnvConfig | null {
  const supabaseUrl = (env.SUPABASE_URL || env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (env.SUPABASE_ANON_KEY || env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  return {
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    supabaseAnonKey,
  };
}

function isBillNotFoundRpcError(status: number, bodyText: string): boolean {
  if (status === 404) {
    return true;
  }
  const normalized = bodyText.toUpperCase();
  return normalized.includes('BILL_NOT_FOUND') || normalized.includes('P0002');
}

export async function fetchPublicBillByTokenFromRpc(
  token: string | null | undefined,
  options?: {
    fetchImpl?: typeof fetch;
    env?: Record<string, string | undefined>;
  },
): Promise<PublicBillFetchResult> {
  if (!isValidShareTokenFormat(token)) {
    return { ok: false, reason: 'not_found' };
  }

  const config = resolveSupabaseAnonConfig(options?.env);
  if (!config) {
    return { ok: false, reason: 'upstream_error', statusClass: 'config_missing' };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const endpoint = `${config.supabaseUrl}/rest/v1/rpc/get_public_bill_by_token`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS);

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        apikey: config.supabaseAnonKey,
        Authorization: `Bearer ${config.supabaseAnonKey}`,
      },
      body: JSON.stringify({ p_share_token: token.trim() }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      if (isBillNotFoundRpcError(response.status, errorText)) {
        return { ok: false, reason: 'not_found' };
      }
      const statusClass = `${Math.floor(response.status / 100)}xx`;
      return { ok: false, reason: 'upstream_error', statusClass };
    }

    const rawPayload: unknown = await response.json().catch(() => null);
    if (!rawPayload) {
      return { ok: false, reason: 'not_found' };
    }

    const parsed = PublicBillProjectionSchema.safeParse(rawPayload);
    if (!parsed.success) {
      return { ok: false, reason: 'upstream_error', statusClass: 'invalid_payload' };
    }

    return { ok: true, data: parsed.data };
  } catch (error) {
    const statusClass =
      error instanceof Error && error.name === 'AbortError' ? 'timeout' : 'network_error';
    return { ok: false, reason: 'upstream_error', statusClass };
  } finally {
    clearTimeout(timeoutId);
  }
}
