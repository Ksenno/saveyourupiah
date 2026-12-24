import { z } from 'zod';
import { supabase } from '@/lib/supabase';

const DecimalAmountSchema = z.string().regex(/^\d+$/, 'Amount must be a non-negative integer string');

export const PublicBillHeaderSchema = z.object({
  title: z.string().trim().min(1),
  created_at: z.string().min(1),
  grand_total: DecimalAmountSchema,
  subtotal: DecimalAmountSchema,
  tax_amount: DecimalAmountSchema,
  service_amount: DecimalAmountSchema,
  discount_amount: DecimalAmountSchema,
  split_mode: z.enum(['proportional', 'equal']),
});

export const PublicBillParticipantSchema = z.object({
  display_name: z.string().trim().min(1),
  calculated_total: DecimalAmountSchema,
  is_paid: z.boolean(),
  item_count: z.number().int().min(0),
});

export const PublicBillItemSchema = z.object({
  name: z.string().trim().min(1),
  quantity: z.number().int().min(1),
  unit_price: DecimalAmountSchema,
});

export const PublicPayoutMethodSchema = z.object({
  type: z.enum(['bank', 'ewallet', 'qris']),
  provider: z.string().trim().min(1),
  account_number: z.string().trim().min(1).nullable().optional(),
  account_name: z.string().trim().min(1).nullable().optional(),
});

export const PublicBillPayoutSchema = z.object({
  enabled: z.boolean(),
  methods: z.array(PublicPayoutMethodSchema).default([]),
  qris_available: z.boolean(),
});

export const PublicBillPayloadSchema = z.object({
  bill: PublicBillHeaderSchema,
  participants: z.array(PublicBillParticipantSchema),
  items: z.array(PublicBillItemSchema),
  payout: PublicBillPayoutSchema,
});

export const PublicBillMediaDataSchema = z.object({
  signed_url: z.string().url(),
  expires_in: z.number().int().positive(),
});

const PublicBillMediaEnvelopeSchema = z.object({
  data: PublicBillMediaDataSchema.nullable(),
  error: z
    .object({
      code: z.string().optional(),
      message: z.string().optional(),
      retryable: z.boolean().optional(),
    })
    .nullable()
    .optional(),
  request_id: z.string().optional(),
});

export type PublicBillHeader = z.infer<typeof PublicBillHeaderSchema>;
export type PublicBillParticipant = z.infer<typeof PublicBillParticipantSchema>;
export type PublicBillItem = z.infer<typeof PublicBillItemSchema>;
export type PublicPayoutMethod = z.infer<typeof PublicPayoutMethodSchema>;
export type PublicBillPayout = z.infer<typeof PublicBillPayoutSchema>;
export type PublicBillPayload = z.infer<typeof PublicBillPayloadSchema>;

export interface PublicBillQrisMedia {
  signedUrl: string;
  expiresIn: number;
}

export type PublicBillErrorCode =
  | 'BILL_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE';

export class PublicBillError extends Error {
  readonly code: PublicBillErrorCode;
  readonly retryAfter?: number;

  constructor(code: PublicBillErrorCode, message: string, retryAfter?: number) {
    super(message);
    this.name = 'PublicBillError';
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const GENERIC_NOT_FOUND_MESSAGE = 'This bill is unavailable or the link has been revoked.';

export function parsePublicBillPayload(raw: unknown): PublicBillPayload {
  const result = PublicBillPayloadSchema.safeParse(raw);
  if (!result.success) {
    throw new PublicBillError(
      'INVALID_RESPONSE',
      'Received an unexpected bill format from the server.',
    );
  }

  const parsed = result.data;
  if (!parsed.payout.enabled) {
    return {
      ...parsed,
      payout: {
        enabled: false,
        methods: [],
        qris_available: false,
      },
    };
  }

  return parsed;
}

export function parsePublicBillMediaResponse(raw: unknown): PublicBillQrisMedia {
  const direct = PublicBillMediaDataSchema.safeParse(raw);
  if (direct.success) {
    return {
      signedUrl: direct.data.signed_url,
      expiresIn: direct.data.expires_in,
    };
  }

  const envelope = PublicBillMediaEnvelopeSchema.safeParse(raw);
  if (envelope.success && envelope.data.data && !envelope.data.error) {
    return {
      signedUrl: envelope.data.data.signed_url,
      expiresIn: envelope.data.data.expires_in,
    };
  }

  throw new PublicBillError('INVALID_RESPONSE', 'Received an invalid QRIS response.');
}

interface RpcLikeError {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  status?: number | null;
}

export function classifyPublicBillRpcError(error: RpcLikeError | null | undefined): PublicBillError {
  const combined = `${error?.code ?? ''} ${error?.message ?? ''} ${error?.details ?? ''}`.toUpperCase();
  if (
    error?.status === 404 ||
    combined.includes('BILL_NOT_FOUND') ||
    combined.includes('NOT_FOUND') ||
    combined.includes('PGRST116')
  ) {
    return new PublicBillError('BILL_NOT_FOUND', GENERIC_NOT_FOUND_MESSAGE);
  }

  return new PublicBillError(
    'NETWORK_ERROR',
    'Could not load this bill. Check your connection and try again.',
  );
}

export async function fetchPublicBillByToken(token: string): Promise<PublicBillPayload> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new PublicBillError('BILL_NOT_FOUND', GENERIC_NOT_FOUND_MESSAGE);
  }

  let rpcResult: { data: unknown; error: RpcLikeError | null };
  try {
    rpcResult = await supabase.rpc(
      'get_public_bill_by_token' as never,
      { p_share_token: trimmed } as never,
    );
  } catch {
    throw new PublicBillError(
      'NETWORK_ERROR',
      'Could not load this bill. Check your connection and try again.',
    );
  }

  if (rpcResult.error) {
    throw classifyPublicBillRpcError(rpcResult.error);
  }

  if (rpcResult.data === null || rpcResult.data === undefined) {
    throw new PublicBillError('BILL_NOT_FOUND', GENERIC_NOT_FOUND_MESSAGE);
  }

  return parsePublicBillPayload(rpcResult.data);
}

export async function fetchPublicBillQrisUrl(token: string): Promise<PublicBillQrisMedia> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new PublicBillError('BILL_NOT_FOUND', 'QRIS is unavailable for this bill.');
  }

  const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new PublicBillError(
      'NETWORK_ERROR',
      'Could not load QRIS right now. Please try again later.',
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000);

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/functions/v1/get-public-bill-media`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
      },
      signal: controller.signal,
      body: JSON.stringify({ share_token: trimmed }),
    });
  } catch {
    throw new PublicBillError(
      'NETWORK_ERROR',
      'Could not reach server to load QRIS. Please try again.',
    );
  } finally {
    clearTimeout(timeoutId);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.status === 404) {
    throw new PublicBillError('BILL_NOT_FOUND', 'QRIS is unavailable for this bill.');
  }

  if (response.status === 429) {
    const retryHeader = response.headers?.get('Retry-After');
    const parsedRetry = retryHeader ? Number.parseInt(retryHeader, 10) : Number.NaN;
    const retryAfter = Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : undefined;
    throw new PublicBillError(
      'RATE_LIMITED',
      'Too many QRIS requests. Please wait a moment and try again.',
      retryAfter,
    );
  }

  if (!response.ok) {
    const envelopeError =
      payload && typeof payload === 'object' && 'error' in payload
        ? (payload as { error?: { code?: string } | null }).error
        : null;
    if (envelopeError?.code === 'BILL_NOT_FOUND') {
      throw new PublicBillError('BILL_NOT_FOUND', 'QRIS is unavailable for this bill.');
    }
    if (envelopeError?.code === 'RATE_LIMITED') {
      throw new PublicBillError(
        'RATE_LIMITED',
        'Too many QRIS requests. Please wait a moment and try again.',
      );
    }
    throw new PublicBillError(
      'NETWORK_ERROR',
      'Could not load QRIS right now. Please try again.',
    );
  }

  return parsePublicBillMediaResponse(payload);
}

export function getPublicBillCardUrl(token: string, origin?: string): string {
  const trimmed = token.trim();
  const path = `/api/bill-card/${encodeURIComponent(trimmed)}`;
  const resolvedOrigin = (origin ?? process.env.EXPO_PUBLIC_APP_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (!resolvedOrigin) {
    return path;
  }
  return `${resolvedOrigin}${path}`;
}
