import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database';
import {
  USERNAME_REGEX,
  normalizeUsername,
  validateUsernameFormat,
} from '@/utils/username';

export { USERNAME_REGEX, normalizeUsername, validateUsernameFormat };

export interface UsernameAvailabilityResult {
  available: boolean;
  reason: 'ok' | 'invalid_format' | 'taken';
}

export async function checkUsernameAvailability(
  username: string,
): Promise<UsernameAvailabilityResult> {
  const clean = normalizeUsername(username);
  if (!USERNAME_REGEX.test(clean)) {
    return { available: false, reason: 'invalid_format' };
  }

  const { data, error } = await supabase.rpc('is_username_available', {
    p_username: clean,
  });

  if (error) {
    throw new Error(error.message);
  }

  const result = data as unknown as Partial<UsernameAvailabilityResult> | null;
  if (result?.available === true && result.reason === 'ok') {
    return { available: true, reason: 'ok' };
  }
  if (result?.reason === 'invalid_format') {
    return { available: false, reason: 'invalid_format' };
  }
  return { available: false, reason: 'taken' };
}

export const payoutMethodSchema = z
  .object({
    id: z.string().uuid(),
    type: z.enum(['bank', 'ewallet', 'qris']),
    provider: z.string().trim().max(40).nullable().optional(),
    account_number: z.string().trim().max(40).nullable().optional(),
    account_name: z.string().trim().max(80).nullable().optional(),
    qris_path: z.string().trim().nullable().optional(),
    is_default: z.boolean(),
    is_public: z.boolean(),
  })
  .superRefine((method, ctx) => {
    if (method.type === 'qris') {
      if (!method.qris_path) {
        ctx.addIssue({
          code: 'custom',
          message: 'QRIS method requires an uploaded image path.',
          path: ['qris_path'],
        });
      }
      return;
    }
    if (!method.provider || method.provider.length < 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a bank or e-wallet provider name.',
        path: ['provider'],
      });
    }
    if (!method.account_number || method.account_number.length < 3) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter a valid account number.',
        path: ['account_number'],
      });
    }
    if (!method.account_name || method.account_name.length < 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Enter the account holder name.',
        path: ['account_name'],
      });
    }
  });

export type PayoutMethod = z.infer<typeof payoutMethodSchema>;

export interface UserProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  payment_info: PayoutMethod[];
  updated_at: string;
}

export async function fetchMyProfile(userId: string): Promise<UserProfile> {
  const { data, error } = await supabase
    .from('users')
    .select('id, username, display_name, avatar_url, payment_info, updated_at')
    .eq('id', userId)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  const parsedPayout = z.array(payoutMethodSchema).safeParse(data.payment_info);

  return {
    id: data.id,
    username: data.username,
    display_name: data.display_name,
    avatar_url: data.avatar_url,
    payment_info: parsedPayout.success ? parsedPayout.data : [],
    updated_at: data.updated_at,
  };
}

export interface UpdateMyProfileInput {
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  paymentInfo?: PayoutMethod[];
}

export async function updateMyProfile(input: UpdateMyProfileInput): Promise<UserProfile> {
  const { data, error } = await supabase.rpc('update_my_profile', {
    p_username: input.username,
    p_display_name: input.displayName,
    p_avatar_url: input.avatarUrl,
    p_payment_info: input.paymentInfo as unknown as Json | undefined,
  });

  if (error) {
    throw new Error(error.message);
  }

  const row = data as unknown as {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    payment_info: unknown;
    updated_at: string;
  };
  const parsedPayout = z.array(payoutMethodSchema).safeParse(row.payment_info);

  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    payment_info: parsedPayout.success ? parsedPayout.data : [],
    updated_at: row.updated_at,
  };
}

export function createUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
