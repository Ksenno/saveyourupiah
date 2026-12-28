import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';
import { z } from 'zod';
import { supabase } from '@/lib/supabase';

const DecimalAmountSchema = z
  .string()
  .regex(/^\d+$/, 'Amount must be a non-negative integer string');

const PositiveDecimalAmountSchema = z
  .string()
  .regex(/^[1-9]\d*$/, 'Amount must be a positive integer string');

const UuidSchema = z.string().uuid();

export const GoalModeSchema = z.enum(['treasurer', 'self_managed']);
export type GoalMode = z.infer<typeof GoalModeSchema>;

export const GoalRoleSchema = z.enum(['admin', 'treasurer', 'member']);
export type GoalRole = z.infer<typeof GoalRoleSchema>;

export const ContributionStatusSchema = z.enum(['pending', 'confirmed', 'rejected']);
export type ContributionStatus = z.infer<typeof ContributionStatusSchema>;

export const ReviewDecisionSchema = z.enum(['confirm', 'reject']);
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;

export const GoalPaymentDestinationSchema = z.object({
  type: z.enum(['bank', 'ewallet', 'qris']),
  provider: z.string().trim().min(1).max(40).nullable().optional(),
  account_number: z.string().trim().min(1).max(40).nullable().optional(),
  account_name: z.string().trim().min(1).max(80).nullable().optional(),
  qris_path: z.string().trim().min(1).nullable().optional(),
});
export type GoalPaymentDestination = z.infer<typeof GoalPaymentDestinationSchema>;

const NullablePaymentDestinationSchema = z.preprocess((value) => {
  if (value === null || value === undefined) {
    return null;
  }
  if (
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value as Record<string, unknown>).length === 0
  ) {
    return null;
  }
  return value;
}, GoalPaymentDestinationSchema.nullable());

export const SharedGoalListItemSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1),
  mode: GoalModeSchema,
  target_amount: DecimalAmountSchema,
  confirmed_total: DecimalAmountSchema,
  progress_percent: z.number().int().min(0).max(100),
  member_count: z.number().int().min(0),
  pending_count: z.number().int().min(0),
  deadline: z.string().nullable(),
  my_role: GoalRoleSchema,
  is_admin: z.boolean(),
  is_treasurer: z.boolean(),
  created_at: z.string().min(1),
});
export type SharedGoalListItem = z.infer<typeof SharedGoalListItemSchema>;

export const GoalMemberSummarySchema = z.object({
  user_id: z.string().uuid(),
  display_name: z.string().trim().min(1),
  username: z.string().trim().min(1),
  role: GoalRoleSchema,
  is_admin: z.boolean(),
  personal_target: DecimalAmountSchema.nullable(),
  confirmed_total: DecimalAmountSchema,
  pending_total: DecimalAmountSchema,
  personal_streak_weeks: z.number().int().min(0),
});
export type GoalMemberSummary = z.infer<typeof GoalMemberSummarySchema>;

export const GoalContributionItemSchema = z.object({
  id: z.string().uuid(),
  member_user_id: z.string().uuid(),
  display_name: z.string().trim().min(1),
  amount: DecimalAmountSchema,
  status: ContributionStatusSchema,
  proof_image_path: z.string().nullable(),
  rejection_reason: z.string().nullable(),
  note: z.string().nullable().optional().default(null),
  created_at: z.string().min(1),
  confirmed_at: z.string().nullable(),
});
export type GoalContributionItem = z.infer<typeof GoalContributionItemSchema>;

export const GoalStreaksSchema = z.object({
  personal_weeks: z.number().int().min(0),
  group_weeks: z.number().int().min(0),
  timezone: z.string().min(1),
});
export type GoalStreaks = z.infer<typeof GoalStreaksSchema>;

export const GoalSummaryGoalSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1),
  mode: GoalModeSchema,
  target_amount: DecimalAmountSchema,
  confirmed_total: DecimalAmountSchema,
  progress_percent: z.number().int().min(0).max(100),
  deadline: z.string().nullable(),
  is_active: z.boolean(),
  treasurer_user_id: z.string().uuid().nullable(),
  payment_destination: NullablePaymentDestinationSchema,
  my_role: GoalRoleSchema,
  is_admin: z.boolean(),
  is_treasurer: z.boolean(),
  pending_count: z.number().int().min(0),
  created_at: z.string().min(1),
});
export type GoalSummaryGoal = z.infer<typeof GoalSummaryGoalSchema>;

export const GoalSummarySchema = z.object({
  goal: GoalSummaryGoalSchema,
  members: z.array(GoalMemberSummarySchema),
  contributions: z.array(GoalContributionItemSchema),
  streaks: GoalStreaksSchema,
});
export type GoalSummary = z.infer<typeof GoalSummarySchema>;

export const CreateSharedGoalInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Goal title must be at least 3 characters.')
      .max(120, 'Goal title must be at most 120 characters.'),
    targetAmount: PositiveDecimalAmountSchema,
    mode: GoalModeSchema,
    deadline: z.string().datetime().nullable().optional(),
    paymentDestination: GoalPaymentDestinationSchema.nullable().optional(),
    personalTarget: DecimalAmountSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'self_managed' && data.paymentDestination != null) {
      ctx.addIssue({
        code: 'custom',
        message: 'Self-managed goals cannot include a shared payment destination.',
        path: ['paymentDestination'],
      });
    }
  });
export type CreateSharedGoalInput = z.infer<typeof CreateSharedGoalInputSchema>;

export const CreatedSharedGoalResultSchema = z.object({
  goal_id: z.string().uuid(),
  title: z.string().trim().min(1),
  mode: GoalModeSchema,
  target_amount: DecimalAmountSchema,
  invite_code: z.string().min(1),
  deadline: z.string().nullable(),
  created_at: z.string().min(1),
});
export type CreatedSharedGoalResult = z.infer<typeof CreatedSharedGoalResultSchema>;

export const JoinedSharedGoalResultSchema = z.object({
  goal_id: z.string().uuid(),
  title: z.string().trim().min(1),
  mode: GoalModeSchema,
  target_amount: DecimalAmountSchema,
  joined_at: z.string().min(1),
});
export type JoinedSharedGoalResult = z.infer<typeof JoinedSharedGoalResultSchema>;

export const GoalInviteCodeResultSchema = z.object({
  goal_id: z.string().uuid(),
  invite_code: z.string().min(1),
});
export type GoalInviteCodeResult = z.infer<typeof GoalInviteCodeResultSchema>;

export const DeleteSharedGoalResultSchema = z.object({
  goal_id: z.string().uuid(),
  deleted: z.boolean(),
});
export type DeleteSharedGoalResult = z.infer<typeof DeleteSharedGoalResultSchema>;

export const CreateGoalContributionInputSchema = z.object({
  goalId: z.string().uuid(),
  amount: PositiveDecimalAmountSchema,
  proofImagePath: z.string().trim().min(1).nullable().optional(),
  note: z.string().trim().max(280).nullable().optional(),
  contributionId: z.string().uuid().optional(),
});
export type CreateGoalContributionInput = z.infer<typeof CreateGoalContributionInputSchema>;

export const CreatedGoalContributionResultSchema = z.object({
  id: z.string().uuid(),
  goal_id: z.string().uuid(),
  amount: DecimalAmountSchema,
  status: ContributionStatusSchema,
  proof_image_path: z.string().nullable(),
  created_at: z.string().min(1),
  confirmed_at: z.string().nullable(),
});
export type CreatedGoalContributionResult = z.infer<typeof CreatedGoalContributionResultSchema>;

export const ReviewGoalContributionInputSchema = z
  .object({
    contributionId: z.string().uuid(),
    decision: ReviewDecisionSchema,
    rejectionReason: z.string().trim().max(300).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'reject') {
      const trimmed = data.rejectionReason?.trim() ?? '';
      if (trimmed.length < 1) {
        ctx.addIssue({
          code: 'custom',
          message: 'A rejection reason is required when rejecting a contribution.',
          path: ['rejectionReason'],
        });
      }
    }
  });
export type ReviewGoalContributionInput = z.infer<typeof ReviewGoalContributionInputSchema>;

export const ReviewedGoalContributionResultSchema = z.object({
  id: z.string().uuid(),
  goal_id: z.string().uuid(),
  status: ContributionStatusSchema,
  confirmed_by: z.string().uuid().nullable(),
  confirmed_at: z.string().nullable(),
  rejection_reason: z.string().nullable(),
});
export type ReviewedGoalContributionResult = z.infer<typeof ReviewedGoalContributionResultSchema>;

export type SharedGoalErrorCode =
  | 'INVITE_INVALID'
  | 'ALREADY_MEMBER'
  | 'GOAL_NOT_MEMBER'
  | 'TREASURER_REQUIRED'
  | 'CONTRIBUTION_ALREADY_REVIEWED'
  | 'RATE_LIMITED'
  | 'GOAL_MEMBER_LIMIT_REACHED'
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'NETWORK_ERROR';

export class SharedGoalError extends Error {
  readonly code: SharedGoalErrorCode;

  constructor(code: SharedGoalErrorCode, message: string) {
    super(message);
    this.name = 'SharedGoalError';
    this.code = code;
  }
}

export interface RpcLikeError {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
  status?: number | null;
}

export function classifySharedGoalRpcError(
  error: RpcLikeError | null | undefined,
): SharedGoalError {
  const combined =
    `${error?.code ?? ''} ${error?.message ?? ''} ${error?.details ?? ''} ${error?.hint ?? ''}`.toUpperCase();

  if (
    error?.status === 401 ||
    error?.code === '28000' ||
    combined.includes('UNAUTHENTICATED') ||
    combined.includes('NOT_AUTHENTICATED') ||
    combined.includes('JWT')
  ) {
    return new SharedGoalError('UNAUTHENTICATED', 'Please sign in to access shared goals.');
  }

  if (combined.includes('CONTRIBUTION_ALREADY_REVIEWED')) {
    return new SharedGoalError(
      'CONTRIBUTION_ALREADY_REVIEWED',
      'This contribution has already been reviewed.',
    );
  }

  if (combined.includes('TREASURER_REQUIRED')) {
    return new SharedGoalError(
      'TREASURER_REQUIRED',
      'Only the designated treasurer can review contributions for this goal.',
    );
  }

  if (combined.includes('GOAL_NOT_MEMBER')) {
    return new SharedGoalError(
      'GOAL_NOT_MEMBER',
      'You are not an active member of this shared goal.',
    );
  }

  if (combined.includes('GOAL_MEMBER_LIMIT_REACHED')) {
    return new SharedGoalError(
      'GOAL_MEMBER_LIMIT_REACHED',
      'This shared goal has reached its maximum number of members.',
    );
  }

  if (error?.status === 429 || combined.includes('RATE_LIMITED')) {
    return new SharedGoalError(
      'RATE_LIMITED',
      'Too many attempts. Please wait a minute and try again.',
    );
  }

  if (combined.includes('ALREADY_MEMBER') || error?.code === '23505') {
    return new SharedGoalError('ALREADY_MEMBER', 'You are already a member of this shared goal.');
  }

  if (combined.includes('INVITE_INVALID')) {
    return new SharedGoalError(
      'INVITE_INVALID',
      'Invite code is invalid, expired, or has been rotated.',
    );
  }

  if (
    combined.includes('INVALID_ARGUMENT') ||
    combined.includes('VALIDATION_ERROR') ||
    combined.includes('ADMIN_REQUIRED') ||
    combined.includes('GOAL_INACTIVE') ||
    combined.includes('NOT_FOUND') ||
    error?.code === '22023' ||
    error?.code === '22P02' ||
    error?.code === '23514'
  ) {
    return new SharedGoalError(
      'VALIDATION_ERROR',
      'Please check your input values and try again.',
    );
  }

  return new SharedGoalError(
    'NETWORK_ERROR',
    'Could not complete the shared goal request. Please try again.',
  );
}

export const sharedGoalKeys = {
  all: ['shared-goals'] as const,
  detail: (goalId: string) => ['shared-goal', goalId] as const,
};

export function createContributionUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const ALLOWED_PROOF_EXTENSIONS = ['jpg', 'png', 'webp'] as const;
export type TransferProofExtension = (typeof ALLOWED_PROOF_EXTENSIONS)[number];

const PROOF_PATH_REGEX =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([A-Za-z0-9_-]+)\.(jpg|jpeg|png|webp)$/i;

export function buildTransferProofPath(
  goalId: string,
  userId: string,
  contributionId: string,
  ext: TransferProofExtension = 'jpg',
): string {
  if (
    !UuidSchema.safeParse(goalId).success ||
    !UuidSchema.safeParse(userId).success ||
    !UuidSchema.safeParse(contributionId).success
  ) {
    throw new SharedGoalError(
      'VALIDATION_ERROR',
      'Invalid goal, user, or contribution identifier for transfer proof path.',
    );
  }
  if (!ALLOWED_PROOF_EXTENSIONS.includes(ext)) {
    throw new SharedGoalError('VALIDATION_ERROR', 'Unsupported transfer proof file extension.');
  }
  return `${goalId}/${userId}/${contributionId}.${ext}`;
}

export function isValidTransferProofPath(
  path: string,
  expectedGoalId?: string,
  expectedUserId?: string,
): boolean {
  if (!path || path.includes('..') || path.startsWith('/') || path.includes('\\')) {
    return false;
  }
  const match = PROOF_PATH_REGEX.exec(path);
  if (!match) {
    return false;
  }
  const [, pathGoalId, pathUserId] = match;
  if (expectedGoalId && pathGoalId?.toLowerCase() !== expectedGoalId.toLowerCase()) {
    return false;
  }
  if (expectedUserId && pathUserId?.toLowerCase() !== expectedUserId.toLowerCase()) {
    return false;
  }
  return true;
}

export interface UploadTransferProofInput {
  goalId: string;
  userId: string;
  contributionId: string;
  imageUri: string;
}

export async function compressAndUploadTransferProof({
  goalId,
  userId,
  contributionId,
  imageUri,
}: UploadTransferProofInput): Promise<{ path: string; mimeType: 'image/jpeg' }> {
  const trimmedUri = imageUri.trim();
  if (!trimmedUri) {
    throw new SharedGoalError('VALIDATION_ERROR', 'Please select a transfer proof image.');
  }

  const filePath = buildTransferProofPath(goalId, userId, contributionId, 'jpg');

  const context = ImageManipulator.manipulate(trimmedUri);
  context.resize({ width: 1440 });
  const rendered = await context.renderAsync();
  const compressed = await rendered.saveAsync({
    compress: 0.78,
    format: SaveFormat.JPEG,
  });

  const fileResponse = await fetch(compressed.uri);

  if (Platform.OS === 'web') {
    const blob = await fileResponse.blob();
    const { error } = await supabase.storage.from('transfer-proofs').upload(filePath, blob, {
      contentType: 'image/jpeg',
      upsert: false,
    });
    if (error) {
      throw classifySharedGoalRpcError(error);
    }
  } else {
    const arrayBuffer = await fileResponse.arrayBuffer();
    const { error } = await supabase.storage
      .from('transfer-proofs')
      .upload(filePath, arrayBuffer, {
        contentType: 'image/jpeg',
        upsert: false,
      });
    if (error) {
      throw classifySharedGoalRpcError(error);
    }
  }

  return { path: filePath, mimeType: 'image/jpeg' };
}

export const TRANSFER_PROOF_SIGNED_URL_TTL_SECONDS = 300;

export async function createTransferProofSignedUrl(
  proofPath: string,
): Promise<{ signedUrl: string; expiresIn: number }> {
  if (!isValidTransferProofPath(proofPath)) {
    throw new SharedGoalError('VALIDATION_ERROR', 'Invalid transfer proof path.');
  }

  const { data, error } = await supabase.storage
    .from('transfer-proofs')
    .createSignedUrl(proofPath, TRANSFER_PROOF_SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    throw classifySharedGoalRpcError(error);
  }

  return {
    signedUrl: data.signedUrl,
    expiresIn: TRANSFER_PROOF_SIGNED_URL_TTL_SECONDS,
  };
}

export function calculateGoalProgressPercent(confirmedTotal: string, targetAmount: string): number {
  if (!DecimalAmountSchema.safeParse(confirmedTotal).success) {
    return 0;
  }
  if (!PositiveDecimalAmountSchema.safeParse(targetAmount).success) {
    return 0;
  }
  const confirmed = BigInt(confirmedTotal);
  const target = BigInt(targetAmount);
  if (confirmed <= 0n || target <= 0n) {
    return 0;
  }
  const percent = Number((confirmed * 100n) / target);
  return Math.max(0, Math.min(100, percent));
}

export function formatStreakLabel(weeks: number): string {
  const safeWeeks = Number.isFinite(weeks) && weeks > 0 ? Math.floor(weeks) : 0;
  if (safeWeeks === 0) {
    return 'No streak yet';
  }
  return safeWeeks === 1 ? '1 week' : `${safeWeeks} weeks`;
}

async function callSharedGoalRpc<T>(
  fnName: string,
  params: Record<string, unknown> | undefined,
  schema: z.ZodType<T>,
): Promise<T> {
  let rpcResult: { data: unknown; error: RpcLikeError | null };
  try {
    rpcResult = params
      ? await supabase.rpc(fnName as never, params as never)
      : await supabase.rpc(fnName as never);
  } catch {
    throw new SharedGoalError(
      'NETWORK_ERROR',
      'Could not connect to server. Check your connection and try again.',
    );
  }

  if (rpcResult.error) {
    throw classifySharedGoalRpcError(rpcResult.error);
  }

  const parsed = schema.safeParse(rpcResult.data);
  if (!parsed.success) {
    throw new SharedGoalError(
      'VALIDATION_ERROR',
      'Received an unexpected shared goal response from the server.',
    );
  }

  return parsed.data;
}

export async function listMySharedGoals(): Promise<SharedGoalListItem[]> {
  return callSharedGoalRpc('list_my_shared_goals', undefined, z.array(SharedGoalListItemSchema));
}

export async function getGoalSummary(goalId: string): Promise<GoalSummary> {
  if (!UuidSchema.safeParse(goalId).success) {
    throw new SharedGoalError('VALIDATION_ERROR', 'Invalid goal ID.');
  }
  return callSharedGoalRpc('get_goal_summary', { p_goal_id: goalId }, GoalSummarySchema);
}

export async function createSharedGoal(
  input: CreateSharedGoalInput,
): Promise<CreatedSharedGoalResult> {
  const parsed = CreateSharedGoalInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new SharedGoalError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid shared goal details.',
    );
  }

  const data = parsed.data;
  return callSharedGoalRpc(
    'create_shared_goal',
    {
      p_title: data.title,
      p_target_amount: data.targetAmount,
      p_mode: data.mode,
      p_deadline: data.deadline ?? null,
      p_payment_destination: data.mode === 'treasurer' ? (data.paymentDestination ?? null) : null,
      p_personal_target: data.personalTarget ?? '0',
    },
    CreatedSharedGoalResultSchema,
  );
}

const JoinGoalRpcErrorResponseSchema = z.object({
  ok: z.literal(false),
  error_code: z.enum([
    'INVITE_INVALID',
    'RATE_LIMITED',
    'ALREADY_MEMBER',
    'GOAL_MEMBER_LIMIT_REACHED',
  ]),
});

const JoinGoalRpcSuccessResponseSchema = JoinedSharedGoalResultSchema.extend({
  ok: z.literal(true).optional(),
});

export async function joinGoalByInviteCode(inviteCode: string): Promise<JoinedSharedGoalResult> {
  const trimmed = inviteCode.trim();
  if (!trimmed) {
    throw new SharedGoalError('INVITE_INVALID', 'Please enter a valid invite code.');
  }

  let rpcResult: { data: unknown; error: RpcLikeError | null };
  try {
    rpcResult = await supabase.rpc(
      'join_goal_by_invite_code' as never,
      { p_invite_code: trimmed } as never,
    );
  } catch {
    throw new SharedGoalError(
      'NETWORK_ERROR',
      'Could not connect to server. Check your connection and try again.',
    );
  }

  if (rpcResult.error) {
    throw classifySharedGoalRpcError(rpcResult.error);
  }

  const structuredError = JoinGoalRpcErrorResponseSchema.safeParse(rpcResult.data);
  if (structuredError.success) {
    throw classifySharedGoalRpcError({ message: structuredError.data.error_code });
  }

  const parsed = JoinGoalRpcSuccessResponseSchema.safeParse(rpcResult.data);
  if (!parsed.success) {
    throw new SharedGoalError(
      'VALIDATION_ERROR',
      'Received an unexpected shared goal response from the server.',
    );
  }

  return {
    goal_id: parsed.data.goal_id,
    title: parsed.data.title,
    mode: parsed.data.mode,
    target_amount: parsed.data.target_amount,
    joined_at: parsed.data.joined_at,
  };
}

export async function getGoalInviteCode(goalId: string): Promise<GoalInviteCodeResult> {
  if (!UuidSchema.safeParse(goalId).success) {
    throw new SharedGoalError('VALIDATION_ERROR', 'Invalid goal ID.');
  }
  return callSharedGoalRpc(
    'get_goal_invite_code',
    { p_goal_id: goalId },
    GoalInviteCodeResultSchema,
  );
}

export async function rotateGoalInviteCode(goalId: string): Promise<GoalInviteCodeResult> {
  if (!UuidSchema.safeParse(goalId).success) {
    throw new SharedGoalError('VALIDATION_ERROR', 'Invalid goal ID.');
  }
  return callSharedGoalRpc(
    'rotate_goal_invite_code',
    { p_goal_id: goalId },
    GoalInviteCodeResultSchema,
  );
}

export async function deleteSharedGoal(goalId: string): Promise<DeleteSharedGoalResult> {
  if (!UuidSchema.safeParse(goalId).success) {
    throw new SharedGoalError('VALIDATION_ERROR', 'Invalid goal ID.');
  }
  return callSharedGoalRpc(
    'delete_shared_goal',
    { p_goal_id: goalId },
    DeleteSharedGoalResultSchema,
  );
}

export async function createGoalContribution(
  input: CreateGoalContributionInput,
): Promise<CreatedGoalContributionResult> {
  const parsed = CreateGoalContributionInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new SharedGoalError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid contribution details.',
    );
  }

  const data = parsed.data;
  if (data.proofImagePath && !isValidTransferProofPath(data.proofImagePath, data.goalId)) {
    throw new SharedGoalError('VALIDATION_ERROR', 'Invalid transfer proof path.');
  }

  return callSharedGoalRpc(
    'create_goal_contribution',
    {
      p_goal_id: data.goalId,
      p_amount: data.amount,
      p_proof_image_path: data.proofImagePath ?? null,
      p_note: data.note ?? null,
      p_contribution_id: data.contributionId ?? null,
    },
    CreatedGoalContributionResultSchema,
  );
}

export async function reviewGoalContribution(
  input: ReviewGoalContributionInput,
): Promise<ReviewedGoalContributionResult> {
  const parsed = ReviewGoalContributionInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new SharedGoalError(
      'VALIDATION_ERROR',
      parsed.error.issues[0]?.message ?? 'Invalid review decision.',
    );
  }

  const data = parsed.data;
  return callSharedGoalRpc(
    'review_goal_contribution',
    {
      p_contribution_id: data.contributionId,
      p_decision: data.decision,
      p_rejection_reason: data.decision === 'reject' ? (data.rejectionReason?.trim() ?? null) : null,
    },
    ReviewedGoalContributionResultSchema,
  );
}
