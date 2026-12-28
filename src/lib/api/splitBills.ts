import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import type { SplitMode } from '@/utils/calculateSplitBill';

export interface ScannedReceiptItem {
  name: string;
  qty: number;
  unit_price: string;
}

export interface ScannedReceipt {
  merchant_name?: string | null;
  items: ScannedReceiptItem[];
  subtotal: string;
  tax_amount: string;
  service_amount: string;
  discount_amount: string;
  grand_total: string;
  confidence: 'high' | 'medium' | 'low';
  notes: string[];
}

export interface CreateSplitBillInput {
  title: string;
  receipt_image_path: string | null;
  split_mode: SplitMode;
  amounts: {
    subtotal: string;
    tax: string;
    service: string;
    discount: string;
  };
  participants: {
    client_ref: string;
    user_id: string | null;
    guest_name: string | null;
    display_name: string;
  }[];
  items: {
    client_ref: string;
    name: string;
    quantity: number;
    unit_price: string;
    assignments: {
      participant_ref: string;
      share_weight: string;
    }[];
  }[];
  public_payout_info_enabled: boolean;
}

export interface CreatedSplitBillResult {
  bill_id: string;
  share_url: string;
  share_token: string;
  grand_total: string;
  participants: {
    participant_id: string;
    display_name: string;
    calculated_total: string;
  }[];
}

export interface SplitBillSummary {
  id: string;
  title: string;
  host_user_id: string;
  is_host: boolean;
  split_mode: SplitMode;
  grand_total: string;
  share_enabled: boolean;
  created_at: string;
  participants: {
    id: string;
    user_id: string | null;
    guest_name: string | null;
    display_name_snapshot: string;
    calculated_total: string;
    is_paid: boolean;
    paid_at: string | null;
  }[];
}

export class EdgeApiError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.name = 'EdgeApiError';
    this.code = code;
    this.retryable = retryable;
  }
}

interface EdgeEnvelope<T> {
  data: T | null;
  error: {
    code?: string;
    message?: string;
    retryable?: boolean;
  } | null;
  request_id?: string;
}

function createDraftUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

async function invokeEdgeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    throw new EdgeApiError('UNAUTHENTICATED', 'Please sign in to continue.');
  }

  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new EdgeApiError('TEMPORARILY_UNAVAILABLE', 'Supabase is not configured.');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35_000);

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
      signal: controller.signal,
      body: JSON.stringify(body),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    throw new EdgeApiError(
      'VISION_PROVIDER_ERROR',
      isTimeout
        ? 'Request timed out. Please try again or enter items manually.'
        : 'Network error while connecting to server.',
      true,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  let payload: EdgeEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as EdgeEnvelope<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || payload.error || payload.data === null) {
    const err = payload?.error;
    throw new EdgeApiError(
      err?.code ?? 'INTERNAL_ERROR',
      err?.message ?? 'Request failed. Please try again.',
      Boolean(err?.retryable),
    );
  }

  return payload.data;
}

export async function compressAndUploadReceipt(
  userId: string,
  localUri: string,
): Promise<{ path: string; mimeType: 'image/jpeg' }> {
  const context = ImageManipulator.manipulate(localUri);
  context.resize({ width: 1600 });
  const rendered = await context.renderAsync();
  const compressed = await rendered.saveAsync({
    compress: 0.78,
    format: SaveFormat.JPEG,
  });

  const filePath = `${userId}/draft/${createDraftUuid()}.jpg`;
  const fileResponse = await fetch(compressed.uri);

  if (Platform.OS === 'web') {
    const blob = await fileResponse.blob();
    const { error } = await supabase.storage.from('receipts').upload(filePath, blob, {
      contentType: 'image/jpeg',
      upsert: false,
    });
    if (error) {
      throw new Error(error.message);
    }
  } else {
    const arrayBuffer = await fileResponse.arrayBuffer();
    const { error } = await supabase.storage.from('receipts').upload(filePath, arrayBuffer, {
      contentType: 'image/jpeg',
      upsert: false,
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  return { path: filePath, mimeType: 'image/jpeg' };
}

export async function scanReceipt(
  receiptPath: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' = 'image/jpeg',
): Promise<ScannedReceipt> {
  return invokeEdgeFunction<ScannedReceipt>('scan-receipt', {
    receipt_path: receiptPath,
    mime_type: mimeType,
    locale: 'id-ID',
  });
}

export async function createSplitBill(
  input: CreateSplitBillInput,
): Promise<CreatedSplitBillResult> {
  return invokeEdgeFunction<CreatedSplitBillResult>(
    'create-split-bill',
    input as unknown as Record<string, unknown>,
  );
}

export async function setSplitParticipantPaid(
  participantId: string,
  isPaid: boolean,
): Promise<{ participant_id: string; bill_id: string; is_paid: boolean; paid_at: string | null }> {
  const { data, error } = await supabase.rpc('set_split_participant_paid', {
    p_participant_id: participantId,
    p_is_paid: isPaid,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data as unknown as {
    participant_id: string;
    bill_id: string;
    is_paid: boolean;
    paid_at: string | null;
  };
}

export async function getBillShareLink(billId: string): Promise<{
  bill_id: string;
  share_token: string;
  share_enabled: boolean;
}> {
  const { data, error } = await supabase.rpc('get_bill_share_link', {
    p_bill_id: billId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data as unknown as {
    bill_id: string;
    share_token: string;
    share_enabled: boolean;
  };
}

export async function rotateBillShareToken(billId: string): Promise<{
  bill_id: string;
  share_token: string;
  share_enabled: boolean;
}> {
  const { data, error } = await supabase.rpc('rotate_bill_share_token', {
    p_bill_id: billId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data as unknown as {
    bill_id: string;
    share_token: string;
    share_enabled: boolean;
  };
}

export async function setBillShareEnabled(
  billId: string,
  enabled: boolean,
): Promise<{ bill_id: string; share_enabled: boolean }> {
  const { data, error } = await supabase.rpc('set_bill_share_enabled', {
    p_bill_id: billId,
    p_enabled: enabled,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data as unknown as {
    bill_id: string;
    share_enabled: boolean;
  };
}

export async function listMySplitBills(limit = 20): Promise<SplitBillSummary[]> {
  const { data, error } = await supabase.rpc('list_my_split_bills', {
    p_limit: limit,
  });
  if (error) {
    throw new Error(error.message);
  }
  return (Array.isArray(data) ? data : []) as unknown as SplitBillSummary[];
}

export async function deleteSplitBill(
  billId: string,
): Promise<{ bill_id: string; deleted: boolean }> {
  const { data, error } = await supabase.rpc(
    'delete_split_bill' as never,
    { p_bill_id: billId } as never,
  );
  if (error) {
    throw new Error(error.message);
  }
  return data as unknown as { bill_id: string; deleted: boolean };
}
