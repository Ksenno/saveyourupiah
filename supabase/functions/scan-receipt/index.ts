import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import {
  bytesToBase64,
  CORS_HEADERS,
  detectImageMimeType,
  isValidUserScopedPath,
  jsonError,
  jsonSuccess,
} from '../_shared/http.ts';
import { validateReceiptArithmetic } from '../_shared/validateScannedReceipt.ts';

const MAX_FILE_BYTES = 5_242_880; // 5 MB

const RequestSchema = z.object({
  receipt_path: z.string().trim().min(3).max(255),
  mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
  locale: z.string().trim().max(20).default('id-ID'),
});

const ReceiptResultSchema = z.object({
  merchant_name: z.string().trim().max(100).nullable().optional(),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        qty: z.number().int().min(1).max(10_000),
        unit_price: z.string().regex(/^\d+$/),
      }),
    )
    .min(1)
    .max(100),
  subtotal: z.string().regex(/^\d+$/),
  tax_amount: z.string().regex(/^\d+$/),
  service_amount: z.string().regex(/^\d+$/),
  discount_amount: z.string().regex(/^\d+$/),
  grand_total: z.string().regex(/^\d+$/),
  confidence: z.enum(['high', 'medium', 'low']),
  notes: z.array(z.string().max(200)).max(10).default([]),
});

const RECEIPT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    merchant_name: {
      type: 'string',
      description: 'Store, cafe, or restaurant name if visible on the receipt, otherwise empty string.',
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          qty: { type: 'integer' },
          unit_price: {
            type: 'string',
            description: 'Unit price in whole Indonesian Rupiah as decimal digits only (no separators).',
          },
        },
        required: ['name', 'qty', 'unit_price'],
      },
    },
    subtotal: { type: 'string' },
    tax_amount: { type: 'string' },
    service_amount: { type: 'string' },
    discount_amount: { type: 'string' },
    grand_total: { type: 'string' },
    confidence: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
      description:
        'Use "low" if any price, quantity, subtotal, or grand total is blurry, cropped, or unreadable; "medium" if totals are legible and consistent but some text needs user review; "high" only if everything is sharp and completely visible.',
    },
    notes: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Short user-facing notes about any unclear text, faint digits, or cropped edges. Empty array if confidence is "high".',
    },
  },
  required: [
    'items',
    'subtotal',
    'tax_amount',
    'service_amount',
    'discount_amount',
    'grand_total',
    'confidence',
    'notes',
  ],
};

function extractInteractionText(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;

  if (typeof obj.output_text === 'string' && obj.output_text.trim().length > 0) {
    return obj.output_text.trim();
  }

  // Fallback for raw REST Interactions API response (`steps` -> `model_output` -> `content`)
  if (Array.isArray(obj.steps)) {
    const texts: string[] = [];
    for (let i = obj.steps.length - 1; i >= 0; i -= 1) {
      const step = obj.steps[i] as Record<string, unknown> | undefined;
      if (!step || step.type !== 'model_output') continue;
      if (!Array.isArray(step.content)) continue;
      for (const part of step.content) {
        if (part && typeof part === 'object') {
          const rec = part as Record<string, unknown>;
          if (rec.type === 'text' && typeof rec.text === 'string') {
            texts.push(rec.text);
          }
        }
      }
      if (texts.length > 0) break;
    }
    if (texts.length > 0) {
      return texts.join('').trim();
    }
  }

  // Fallback for `outputs` array shape if returned by API version
  if (Array.isArray(obj.outputs)) {
    const texts: string[] = [];
    for (const out of obj.outputs) {
      if (out && typeof out === 'object') {
        const rec = out as Record<string, unknown>;
        if (rec.type === 'text' && typeof rec.text === 'string') {
          texts.push(rec.text);
        }
      }
    }
    if (texts.length > 0) {
      return texts.join('').trim();
    }
  }

  return null;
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

  const parsedInput = RequestSchema.safeParse(body);
  if (!parsedInput.success) {
    return jsonError('INVALID_ARGUMENT', 'Invalid receipt scan request.', 400, requestId);
  }

  const { receipt_path: receiptPath, locale } = parsedInput.data;
  if (!isValidUserScopedPath(receiptPath, user.id)) {
    return jsonError(
      'FORBIDDEN',
      'You can only scan receipts uploaded to your own private folder.',
      403,
      requestId,
    );
  }

  // Download strictly through user-scoped client so storage RLS is enforced
  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from('receipts')
    .download(receiptPath);

  if (downloadError || !fileBlob) {
    return jsonError('NOT_FOUND', 'Receipt image could not be found.', 404, requestId);
  }

  const bytes = new Uint8Array(await fileBlob.arrayBuffer());
  if (bytes.byteLength === 0) {
    return jsonError('INVALID_ARGUMENT', 'Uploaded receipt image is empty.', 400, requestId);
  }

  if (bytes.byteLength > MAX_FILE_BYTES) {
    return jsonError(
      'FILE_TOO_LARGE',
      'Receipt image exceeds the 5 MB limit.',
      413,
      requestId,
    );
  }

  const detectedMime = detectImageMimeType(bytes);
  if (!detectedMime) {
    return jsonError(
      'UNSUPPORTED_MEDIA_TYPE',
      'Only JPEG, PNG, and WebP receipt images are supported.',
      415,
      requestId,
    );
  }

  // Consume quota atomically before calling the paid Vision provider
  const { data: quotaData, error: quotaError } = await supabase.rpc('consume_scan_quota');
  if (quotaError || !quotaData || typeof quotaData !== 'object') {
    return jsonError(
      'TEMPORARILY_UNAVAILABLE',
      'Could not verify scan quota. Please try again.',
      503,
      requestId,
      true,
    );
  }

  const quota = quotaData as {
    allowed?: boolean;
    code?: string;
    retry_after_seconds?: number;
    remaining_hourly?: number;
    remaining_daily?: number;
  };

  if (!quota.allowed) {
    const retryAfter = String(Math.max(1, quota.retry_after_seconds ?? 60));
    return jsonError(
      quota.code === 'SCAN_DAILY_LIMIT' ? 'SCAN_DAILY_LIMIT' : 'SCAN_HOURLY_LIMIT',
      'Receipt scan limit reached. Try again later or enter items manually.',
      429,
      requestId,
      true,
      { 'Retry-After': retryAfter },
    );
  }

  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiApiKey) {
    return jsonError(
      'TEMPORARILY_UNAVAILABLE',
      'Receipt OCR is temporarily unavailable. Please use manual entry.',
      503,
      requestId,
      true,
    );
  }

  const geminiModel = Deno.env.get('GEMINI_MODEL')?.trim() || 'gemini-3.5-flash-lite';
  const base64Image = bytesToBase64(bytes);

  const prompt = [
    'Extract merchant name, line items, and totals from this restaurant or retail receipt image.',
    `Receipt locale hint: ${locale}.`,
    'Return ONLY JSON matching the provided schema.',
    'Set merchant_name to the store/cafe/restaurant name if visible, otherwise empty string "".',
    'All monetary values MUST be whole Indonesian Rupiah integer strings containing digits only (no "Rp", dots, commas, or decimals).',
    'For each line item, unit_price is the price per single unit (if the receipt shows line total for qty > 1, divide by qty).',
    'If tax, service charge, or discount is not present on the receipt, output "0".',
    'NEVER invent items, NEVER guess blurry/faded/double-exposed/shadowed digits, and NEVER fabricate a subtotal or grand_total if the bottom total section is cropped or missing.',
    'Confidence rules:',
    '- Set confidence to "low" if ANY item price, quantity, subtotal, or grand total is blurry, faded, shadowed, occluded, cropped, or unreadable, OR if the image is not a receipt. Briefly explain what is unclear in notes.',
    '- Set confidence to "medium" ONLY when all item prices, subtotal, and grand total are legible and mathematically consistent, but minor text (such as an item name or merchant name) is slightly unclear or a faint digit required careful reading. List every uncertain item or field in notes.',
    '- Set confidence to "high" ONLY when all item names, quantities, prices, charges, subtotal, and grand total are sharp, completely visible, and mathematically consistent.',
  ].join(' ');

  const startedAt = Date.now();
  console.log('scan-receipt calling_gemini', {
    request_id: requestId,
    model: geminiModel,
    bytes: bytes.byteLength,
    mime: detectedMime,
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25_000);

  let providerResponse: Response;
  try {
    providerResponse = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiApiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: geminiModel,
        store: false,
        generation_config: {
          thinking_level: 'low',
        },
        input: [
          { type: 'text', text: prompt },
          { type: 'image', data: base64Image, mime_type: detectedMime },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RECEIPT_JSON_SCHEMA,
        },
      }),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    console.error('scan-receipt gemini_error', {
      request_id: requestId,
      model: geminiModel,
      is_timeout: isTimeout,
      error_name: err instanceof Error ? err.name : 'unknown',
      elapsed_ms: Date.now() - startedAt,
    });
    return jsonError(
      'VISION_PROVIDER_ERROR',
      isTimeout
        ? 'Receipt scanning timed out. Try a clearer photo or enter manually.'
        : 'Unable to reach receipt scanning service. Try manual entry.',
      isTimeout ? 504 : 502,
      requestId,
      true,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  console.log('scan-receipt gemini_response', {
    request_id: requestId,
    model: geminiModel,
    status: providerResponse.status,
    elapsed_ms: Date.now() - startedAt,
  });

  if (!providerResponse.ok) {
    console.error('scan-receipt upstream error', {
      request_id: requestId,
      model: geminiModel,
      status: providerResponse.status,
    });
    return jsonError(
      'VISION_PROVIDER_ERROR',
      'Receipt scanning service returned an error. Try manual entry.',
      502,
      requestId,
      providerResponse.status >= 500 || providerResponse.status === 429,
    );
  }

  let interactionPayload: unknown;
  try {
    interactionPayload = await providerResponse.json();
  } catch {
    return jsonError(
      'VISION_PROVIDER_ERROR',
      'Invalid response from receipt scanning service.',
      502,
      requestId,
      true,
    );
  }

  const rawText = extractInteractionText(interactionPayload);
  if (!rawText) {
    return jsonError(
      'RECEIPT_UNREADABLE',
      'Could not read items from this receipt. Please enter them manually.',
      422,
      requestId,
      false,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return jsonError(
      'RECEIPT_UNREADABLE',
      'Could not structure items from this receipt. Please enter them manually.',
      422,
      requestId,
      false,
    );
  }

  const validated = ReceiptResultSchema.safeParse(parsedJson);
  if (!validated.success) {
    return jsonError(
      'RECEIPT_UNREADABLE',
      'Receipt text was unclear. Please enter items manually.',
      422,
      requestId,
      false,
    );
  }

  if (validated.data.confidence === 'low') {
    console.warn('scan-receipt rejected_low_confidence', {
      request_id: requestId,
      notes_count: validated.data.notes.length,
    });
    return jsonError(
      'RECEIPT_UNREADABLE',
      'This receipt image is too unclear or cropped to read reliably. Take a sharper photo with all prices and the total visible, or enter items manually.',
      422,
      requestId,
      false,
    );
  }

  const arithmeticCheck = validateReceiptArithmetic(validated.data);
  if (!arithmeticCheck.ok) {
    console.warn('scan-receipt rejected_arithmetic_mismatch', {
      request_id: requestId,
      reason: arithmeticCheck.reason,
      confidence: validated.data.confidence,
    });
    return jsonError(
      'RECEIPT_UNREADABLE',
      'Extracted receipt prices did not match the printed totals. Take a clearer photo or enter items manually.',
      422,
      requestId,
      false,
    );
  }

  return jsonSuccess(validated.data, requestId, 200, {
    'X-Remaining-Hourly': String(quota.remaining_hourly ?? 0),
    'X-Remaining-Daily': String(quota.remaining_daily ?? 0),
  });
});
