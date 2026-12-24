import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import {
  calculateSplitBill,
  SplitCalculationError,
} from '../_shared/calculateSplitBill.ts';
import {
  CORS_HEADERS,
  generateShareToken,
  isValidUserScopedPath,
  jsonError,
  jsonSuccess,
} from '../_shared/http.ts';

const IntegerStringSchema = z.string().trim().regex(/^\d+$/);
const WeightStringSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,6})?$/.test(v) && Number(v) > 0, {
    message: 'share_weight must be a positive decimal with up to 6 places.',
  });

const ParticipantSchema = z.object({
  client_ref: z.string().trim().min(1).max(64),
  user_id: z.string().uuid().nullable().optional(),
  guest_name: z.string().trim().min(1).max(80).nullable().optional(),
  display_name: z.string().trim().min(1).max(80).optional(),
});

const ItemAssignmentSchema = z.object({
  participant_ref: z.string().trim().min(1).max(64),
  share_weight: WeightStringSchema.default('1'),
});

const ItemSchema = z.object({
  client_ref: z.string().trim().min(1).max(64).optional(),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().int().min(1).max(10_000),
  unit_price: IntegerStringSchema,
  assignments: z.array(ItemAssignmentSchema).min(1).max(30),
});

const CreateSplitBillSchema = z.object({
  title: z.string().trim().min(1).max(100),
  receipt_image_path: z.string().trim().max(255).nullable().optional(),
  split_mode: z.enum(['proportional', 'equal']),
  amounts: z.object({
    subtotal: IntegerStringSchema,
    tax: IntegerStringSchema,
    service: IntegerStringSchema,
    discount: IntegerStringSchema,
  }),
  participants: z.array(ParticipantSchema).min(2).max(30),
  items: z.array(ItemSchema).min(1).max(100),
  public_payout_info_enabled: z.boolean().default(false),
});

function mapRpcError(message: string): { code: string; status: number; safeMessage: string } {
  if (message.includes('DUPLICATE_PARTICIPANT')) {
    return {
      code: 'DUPLICATE_PARTICIPANT',
      status: 409,
      safeMessage: 'A registered participant cannot appear more than once.',
    };
  }
  if (message.includes('BILL_TOTAL_MISMATCH')) {
    return {
      code: 'BILL_TOTAL_MISMATCH',
      status: 422,
      safeMessage: 'Bill totals do not reconcile. Please review items and charges.',
    };
  }
  if (message.includes('INVALID_ASSIGNMENT')) {
    return {
      code: 'INVALID_ASSIGNMENT',
      status: 422,
      safeMessage: 'One or more item assignments are invalid.',
    };
  }
  if (message.includes('INVALID_RECEIPT_PATH')) {
    return {
      code: 'INVALID_ARGUMENT',
      status: 400,
      safeMessage: 'The attached receipt image could not be verified.',
    };
  }
  if (message.includes('BILL_SAVE_CONFLICT')) {
    return {
      code: 'BILL_SAVE_CONFLICT',
      status: 409,
      safeMessage: 'Could not save bill due to a temporary conflict. Please retry.',
    };
  }
  if (message.includes('INVALID_ARGUMENT')) {
    return {
      code: 'INVALID_ARGUMENT',
      status: 400,
      safeMessage: 'One or more bill fields are invalid.',
    };
  }
  if (message.includes('UNAUTHENTICATED')) {
    return {
      code: 'UNAUTHENTICATED',
      status: 401,
      safeMessage: 'Authentication is required.',
    };
  }
  return {
    code: 'INTERNAL_ERROR',
    status: 500,
    safeMessage: 'Failed to save split bill.',
  };
}

Deno.serve(async (req: Request) => {
  const requestId = crypto.randomUUID();

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonError('INVALID_ARGUMENT', 'Only POST requests are supported.', 405, requestId);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonError('UNAUTHENTICATED', 'Authentication is required.', 401, requestId);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonError('TEMPORARILY_UNAVAILABLE', 'Service is not ready.', 503, requestId, true);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: { Authorization: authHeader },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return jsonError('UNAUTHENTICATED', 'Invalid or expired session.', 401, requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError('INVALID_ARGUMENT', 'Malformed JSON body.', 400, requestId);
  }

  const parsed = CreateSplitBillSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError('INVALID_ARGUMENT', 'Invalid split bill payload.', 400, requestId);
  }

  const payload = parsed.data;
  const receiptImagePath =
    payload.receipt_image_path && payload.receipt_image_path.length > 0
      ? payload.receipt_image_path
      : null;

  if (receiptImagePath && !isValidUserScopedPath(receiptImagePath, user.id)) {
    return jsonError(
      'FORBIDDEN',
      'Receipt image must belong to your own private folder.',
      403,
      requestId,
    );
  }

  // Validate participant identity and uniqueness before calculation
  const seenRefs = new Set<string>();
  const seenUserIds = new Set<string>();
  for (const participant of payload.participants) {
    if (seenRefs.has(participant.client_ref)) {
      return jsonError(
        'INVALID_ARGUMENT',
        'Duplicate participant reference in request.',
        400,
        requestId,
      );
    }
    seenRefs.add(participant.client_ref);

    const hasUser = Boolean(participant.user_id);
    const hasGuest = Boolean(participant.guest_name);
    if ((hasUser && hasGuest) || (!hasUser && !hasGuest)) {
      return jsonError(
        'INVALID_ARGUMENT',
        'Each participant must be either a registered user or a guest.',
        400,
        requestId,
      );
    }

    if (participant.user_id) {
      if (seenUserIds.has(participant.user_id)) {
        return jsonError(
          'DUPLICATE_PARTICIPANT',
          'A registered user cannot appear more than once on a bill.',
          409,
          requestId,
        );
      }
      seenUserIds.add(participant.user_id);
    }
  }

  // Deterministic server-side BigInt calculation (ignores any client-supplied totals)
  let calculation;
  try {
    calculation = calculateSplitBill({
      splitMode: payload.split_mode,
      taxAmount: payload.amounts.tax,
      serviceAmount: payload.amounts.service,
      discountAmount: payload.amounts.discount,
      expectedSubtotal: payload.amounts.subtotal,
      participants: payload.participants.map((p, index) => ({
        ref: p.client_ref,
        sortOrder: index,
      })),
      items: payload.items.map((item, index) => ({
        ref: item.client_ref || `item_${index + 1}`,
        name: item.name,
        unitPrice: item.unit_price,
        quantity: item.quantity,
        assignments: item.assignments.map((a) => ({
          participantRef: a.participant_ref,
          shareWeight: a.share_weight,
        })),
      })),
    });
  } catch (err) {
    if (err instanceof SplitCalculationError) {
      return jsonError(err.code, err.message, 422, requestId);
    }
    return jsonError('VALIDATION_FAILED', 'Could not calculate split bill totals.', 422, requestId);
  }

  const computedByRef = new Map<string, string>();
  for (const row of calculation.participants) {
    computedByRef.set(row.ref, row.calculatedTotal.toString());
  }

  const rpcParticipants = payload.participants.map((p) => ({
    client_ref: p.client_ref,
    user_id: p.user_id ?? null,
    guest_name: p.user_id ? null : (p.guest_name ?? null),
    display_name: p.display_name ?? p.guest_name ?? 'Participant',
    calculated_total: computedByRef.get(p.client_ref) ?? '0',
  }));

  const rpcItems = payload.items.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    unit_price: item.unit_price,
    assignments: item.assignments.map((a) => ({
      participant_ref: a.participant_ref,
      share_weight: a.share_weight,
    })),
  }));

  const shareToken = generateShareToken();

  const { data: rpcData, error: rpcError } = await supabase.rpc('persist_split_bill', {
    p_title: payload.title,
    p_split_mode: payload.split_mode,
    p_amounts: {
      subtotal: calculation.subtotal.toString(),
      tax: calculation.taxAmount.toString(),
      service: calculation.serviceAmount.toString(),
      discount: calculation.discountAmount.toString(),
      grand_total: calculation.grandTotal.toString(),
    },
    p_participants: rpcParticipants,
    p_items: rpcItems,
    p_share_token: shareToken,
    p_receipt_image_path: receiptImagePath,
    p_public_payout_info_enabled: payload.public_payout_info_enabled,
  });

  if (rpcError || !rpcData || typeof rpcData !== 'object') {
    const mapped = mapRpcError(rpcError?.message ?? '');
    return jsonError(mapped.code, mapped.safeMessage, mapped.status, requestId, mapped.status === 409);
  }

  const persisted = rpcData as {
    bill_id: string;
    grand_total: string;
    participants: Array<{
      participant_id: string;
      display_name: string;
      calculated_total: string;
    }>;
  };

  const publicAppUrl = (Deno.env.get('PUBLIC_APP_URL') || 'https://saveyourupiah.vercel.app').replace(
    /\/+$/,
    '',
  );

  return jsonSuccess(
    {
      bill_id: persisted.bill_id,
      share_url: `${publicAppUrl}/bill/${shareToken}`,
      share_token: shareToken,
      grand_total: persisted.grand_total,
      participants: persisted.participants.map((p) => ({
        participant_id: p.participant_id,
        display_name: p.display_name,
        calculated_total: p.calculated_total,
      })),
    },
    requestId,
    201,
  );
});
