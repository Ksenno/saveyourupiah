import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildTransferProofPath,
  calculateGoalProgressPercent,
  classifySharedGoalRpcError,
  createContributionUuid,
  createGoalContribution,
  createSharedGoal,
  createTransferProofSignedUrl,
  formatStreakLabel,
  getGoalInviteCode,
  getGoalSummary,
  GoalSummarySchema,
  isValidTransferProofPath,
  joinGoalByInviteCode,
  listMySharedGoals,
  reviewGoalContribution,
  rotateGoalInviteCode,
  SharedGoalError,
  sharedGoalKeys,
  SharedGoalListItemSchema,
  TRANSFER_PROOF_SIGNED_URL_TTL_SECONDS,
} from '@/lib/api/sharedGoals';

const { rpcMock, uploadMock, createSignedUrlMock, manipulateMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  uploadMock: vi.fn(),
  createSignedUrlMock: vi.fn(),
  manipulateMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    storage: {
      from: () => ({
        upload: uploadMock,
        createSignedUrl: createSignedUrlMock,
      }),
    },
  },
}));

vi.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: manipulateMock,
  },
  SaveFormat: {
    JPEG: 'jpeg',
  },
}));

vi.mock('react-native', () => ({
  Platform: {
    OS: 'ios',
  },
}));

const GOAL_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CONTRIBUTION_ID = '33333333-3333-4333-8333-333333333333';

const VALID_LIST_ITEM = {
  id: GOAL_ID,
  title: 'Bali Trip 2026',
  mode: 'treasurer' as const,
  target_amount: '6000000',
  confirmed_total: '4200000',
  progress_percent: 70,
  member_count: 4,
  pending_count: 1,
  deadline: '2027-03-01T00:00:00Z',
  my_role: 'treasurer' as const,
  is_admin: true,
  is_treasurer: true,
  created_at: '2026-12-20T10:00:00Z',
};

const VALID_GOAL_SUMMARY = {
  goal: {
    id: GOAL_ID,
    title: 'Bali Trip 2026',
    mode: 'treasurer' as const,
    target_amount: '6000000',
    confirmed_total: '4200000',
    progress_percent: 70,
    deadline: '2027-03-01T00:00:00Z',
    is_active: true,
    treasurer_user_id: USER_ID,
    payment_destination: {
      type: 'bank' as const,
      provider: 'BCA',
      account_number: '8291044210',
      account_name: 'Ardi Saputra',
    },
    my_role: 'treasurer' as const,
    is_admin: true,
    is_treasurer: true,
    pending_count: 1,
    created_at: '2026-12-20T10:00:00Z',
  },
  members: [
    {
      user_id: USER_ID,
      display_name: 'Ardi',
      username: 'ardi',
      role: 'treasurer' as const,
      is_admin: true,
      personal_target: '1500000',
      confirmed_total: '1200000',
      pending_total: '0',
      personal_streak_weeks: 3,
    },
  ],
  contributions: [
    {
      id: CONTRIBUTION_ID,
      member_user_id: USER_ID,
      display_name: 'Ardi',
      amount: '500000',
      status: 'pending' as const,
      proof_image_path: `${GOAL_ID}/${USER_ID}/${CONTRIBUTION_ID}.jpg`,
      rejection_reason: null,
      note: 'Transfer BCA',
      created_at: '2026-12-24T08:00:00Z',
      confirmed_at: null,
    },
  ],
  streaks: {
    personal_weeks: 3,
    group_weeks: 2,
    timezone: 'Asia/Makassar',
  },
};

describe('sharedGoals API', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    uploadMock.mockReset();
    createSignedUrlMock.mockReset();
    manipulateMock.mockReset();
  });

  describe('query keys', () => {
    it('exports stable TanStack Query keys', () => {
      expect(sharedGoalKeys.all).toEqual(['shared-goals']);
      expect(sharedGoalKeys.detail(GOAL_ID)).toEqual(['shared-goal', GOAL_ID]);
    });
  });

  describe('Zod schemas', () => {
    it('parses valid list item and goal summary', () => {
      expect(SharedGoalListItemSchema.parse(VALID_LIST_ITEM).title).toBe('Bali Trip 2026');
      const summary = GoalSummarySchema.parse(VALID_GOAL_SUMMARY);
      expect(summary.goal.payment_destination?.provider).toBe('BCA');
      expect(summary.contributions).toHaveLength(1);
      expect(summary.streaks.timezone).toBe('Asia/Makassar');
    });

    it('normalizes empty payment_destination object to null for self_managed goals', () => {
      const parsed = GoalSummarySchema.parse({
        ...VALID_GOAL_SUMMARY,
        goal: {
          ...VALID_GOAL_SUMMARY.goal,
          mode: 'self_managed',
          treasurer_user_id: null,
          payment_destination: {},
          is_treasurer: false,
        },
      });
      expect(parsed.goal.payment_destination).toBeNull();
    });

    it('rejects fractional decimal amounts', () => {
      expect(
        SharedGoalListItemSchema.safeParse({
          ...VALID_LIST_ITEM,
          target_amount: '6000000.50',
        }).success,
      ).toBe(false);
    });
  });

  describe('classifySharedGoalRpcError', () => {
    it('classifies every SharedGoalErrorCode accurately', () => {
      expect(
        classifySharedGoalRpcError({ code: 'P0002', message: 'INVITE_INVALID' }).code,
      ).toBe('INVITE_INVALID');
      expect(
        classifySharedGoalRpcError({ code: '23505', message: 'ALREADY_MEMBER' }).code,
      ).toBe('ALREADY_MEMBER');
      expect(
        classifySharedGoalRpcError({ code: '42501', message: 'GOAL_NOT_MEMBER' }).code,
      ).toBe('GOAL_NOT_MEMBER');
      expect(
        classifySharedGoalRpcError({ code: '42501', message: 'TREASURER_REQUIRED' }).code,
      ).toBe('TREASURER_REQUIRED');
      expect(
        classifySharedGoalRpcError({ code: 'P0001', message: 'CONTRIBUTION_ALREADY_REVIEWED' })
          .code,
      ).toBe('CONTRIBUTION_ALREADY_REVIEWED');
      expect(
        classifySharedGoalRpcError({ code: 'P0001', message: 'RATE_LIMITED', status: 429 }).code,
      ).toBe('RATE_LIMITED');
      expect(
        classifySharedGoalRpcError({ code: 'P0001', message: 'GOAL_MEMBER_LIMIT_REACHED' }).code,
      ).toBe('GOAL_MEMBER_LIMIT_REACHED');
      expect(
        classifySharedGoalRpcError({ code: '22023', message: 'INVALID_ARGUMENT' }).code,
      ).toBe('VALIDATION_ERROR');
      expect(
        classifySharedGoalRpcError({ code: 'P0002', message: 'NOT_FOUND' }).code,
      ).toBe('VALIDATION_ERROR');
      expect(
        classifySharedGoalRpcError({ code: '28000', message: 'UNAUTHENTICATED' }).code,
      ).toBe('UNAUTHENTICATED');
      expect(
        classifySharedGoalRpcError({ code: 'PGRST301', message: 'JWT expired', status: 401 }).code,
      ).toBe('UNAUTHENTICATED');
      expect(
        classifySharedGoalRpcError({ code: '500', message: 'connection reset' }).code,
      ).toBe('NETWORK_ERROR');
    });
  });

  describe('transfer proof path builder & validator', () => {
    it('builds valid transfer-proofs paths', () => {
      expect(buildTransferProofPath(GOAL_ID, USER_ID, CONTRIBUTION_ID)).toBe(
        `${GOAL_ID}/${USER_ID}/${CONTRIBUTION_ID}.jpg`,
      );
      expect(buildTransferProofPath(GOAL_ID, USER_ID, CONTRIBUTION_ID, 'png')).toBe(
        `${GOAL_ID}/${USER_ID}/${CONTRIBUTION_ID}.png`,
      );
    });

    it('rejects invalid UUIDs in path builder', () => {
      expect(() => buildTransferProofPath('../evil', USER_ID, CONTRIBUTION_ID)).toThrow(
        SharedGoalError,
      );
    });

    it('validates proof paths and rejects traversal / wrong extension / mismatched scope', () => {
      const validPath = `${GOAL_ID}/${USER_ID}/${CONTRIBUTION_ID}.webp`;
      expect(isValidTransferProofPath(validPath)).toBe(true);
      expect(isValidTransferProofPath(validPath, GOAL_ID, USER_ID)).toBe(true);
      expect(isValidTransferProofPath(validPath, USER_ID, USER_ID)).toBe(false);
      expect(isValidTransferProofPath(`/${validPath}`)).toBe(false);
      expect(isValidTransferProofPath(`${GOAL_ID}/../${CONTRIBUTION_ID}.jpg`)).toBe(false);
      expect(isValidTransferProofPath(`${GOAL_ID}\\${USER_ID}\\${CONTRIBUTION_ID}.jpg`)).toBe(
        false,
      );
      expect(isValidTransferProofPath(`${GOAL_ID}/${USER_ID}/${CONTRIBUTION_ID}.svg`)).toBe(false);
    });

    it('creates 300s signed URL for valid proof path', async () => {
      const validPath = buildTransferProofPath(GOAL_ID, USER_ID, CONTRIBUTION_ID);
      createSignedUrlMock.mockResolvedValueOnce({
        data: { signedUrl: 'https://demo.supabase.co/storage/v1/object/sign/transfer-proofs/ok' },
        error: null,
      });

      const res = await createTransferProofSignedUrl(validPath);
      expect(createSignedUrlMock).toHaveBeenCalledWith(
        validPath,
        TRANSFER_PROOF_SIGNED_URL_TTL_SECONDS,
      );
      expect(res).toEqual({
        signedUrl: 'https://demo.supabase.co/storage/v1/object/sign/transfer-proofs/ok',
        expiresIn: 300,
      });
    });

    it('rejects invalid path before calling Storage signed URL API', async () => {
      await expect(createTransferProofSignedUrl('../secret.jpg')).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
      });
      expect(createSignedUrlMock).not.toHaveBeenCalled();
    });
  });

  describe('progress & streak helpers', () => {
    it('calculates BigInt progress percent clamped to 0..100', () => {
      expect(calculateGoalProgressPercent('0', '6000000')).toBe(0);
      expect(calculateGoalProgressPercent('4200000', '6000000')).toBe(70);
      expect(calculateGoalProgressPercent('7500000', '6000000')).toBe(100);
      expect(calculateGoalProgressPercent('1000000000000', '2000000000000')).toBe(50);
      expect(calculateGoalProgressPercent('bad', '6000000')).toBe(0);
      expect(calculateGoalProgressPercent('100', '0')).toBe(0);
    });

    it('formats streak labels cleanly', () => {
      expect(formatStreakLabel(0)).toBe('No streak yet');
      expect(formatStreakLabel(-2)).toBe('No streak yet');
      expect(formatStreakLabel(1)).toBe('1 week');
      expect(formatStreakLabel(4)).toBe('4 weeks');
    });

    it('generates valid contribution UUIDs', () => {
      const id = createContributionUuid();
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    });
  });

  describe('RPC wrappers', () => {
    it('lists shared goals and fetches goal summary', async () => {
      rpcMock.mockResolvedValueOnce({ data: [VALID_LIST_ITEM], error: null });
      const list = await listMySharedGoals();
      expect(rpcMock).toHaveBeenCalledWith('list_my_shared_goals');
      expect(list).toHaveLength(1);

      rpcMock.mockResolvedValueOnce({ data: VALID_GOAL_SUMMARY, error: null });
      const summary = await getGoalSummary(GOAL_ID);
      expect(rpcMock).toHaveBeenCalledWith('get_goal_summary', { p_goal_id: GOAL_ID });
      expect(summary.goal.id).toBe(GOAL_ID);
    });

    it('blocks paymentDestination on self_managed goal creation', async () => {
      await expect(
        createSharedGoal({
          title: 'Emergency Fund',
          targetAmount: '10000000',
          mode: 'self_managed',
          paymentDestination: {
            type: 'bank',
            provider: 'BCA',
            account_number: '123456',
            account_name: 'Ardi',
          },
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(rpcMock).not.toHaveBeenCalled();
    });

    it('creates a treasurer shared goal with expected RPC params', async () => {
      rpcMock.mockResolvedValueOnce({
        data: {
          goal_id: GOAL_ID,
          title: 'Bali Trip 2026',
          mode: 'treasurer',
          target_amount: '6000000',
          invite_code: 'abc123_invite_code_32chars_00000',
          deadline: '2027-03-01T00:00:00Z',
          created_at: '2026-12-25T10:00:00Z',
        },
        error: null,
      });

      const res = await createSharedGoal({
        title: 'Bali Trip 2026',
        targetAmount: '6000000',
        mode: 'treasurer',
        deadline: '2027-03-01T00:00:00Z',
        paymentDestination: {
          type: 'bank',
          provider: 'BCA',
          account_number: '8291044210',
          account_name: 'Ardi Saputra',
        },
        personalTarget: '1500000',
      });

      expect(rpcMock).toHaveBeenCalledWith('create_shared_goal', {
        p_title: 'Bali Trip 2026',
        p_target_amount: '6000000',
        p_mode: 'treasurer',
        p_deadline: '2027-03-01T00:00:00Z',
        p_payment_destination: {
          type: 'bank',
          provider: 'BCA',
          account_number: '8291044210',
          account_name: 'Ardi Saputra',
        },
        p_personal_target: '1500000',
      });
      expect(res.goal_id).toBe(GOAL_ID);
    });

    it('joins goal and reads/rotates invite code', async () => {
      await expect(joinGoalByInviteCode('   ')).rejects.toMatchObject({ code: 'INVITE_INVALID' });

      rpcMock.mockResolvedValueOnce({
        data: {
          ok: true,
          goal_id: GOAL_ID,
          title: 'Bali Trip 2026',
          mode: 'treasurer',
          target_amount: '6000000',
          joined_at: '2026-12-25T10:05:00Z',
        },
        error: null,
      });
      const joined = await joinGoalByInviteCode('  abc123  ');
      expect(rpcMock).toHaveBeenCalledWith('join_goal_by_invite_code', {
        p_invite_code: 'abc123',
      });
      expect(joined).toEqual({
        goal_id: GOAL_ID,
        title: 'Bali Trip 2026',
        mode: 'treasurer',
        target_amount: '6000000',
        joined_at: '2026-12-25T10:05:00Z',
      });

      for (const code of [
        'INVITE_INVALID',
        'RATE_LIMITED',
        'ALREADY_MEMBER',
        'GOAL_MEMBER_LIMIT_REACHED',
      ] as const) {
        rpcMock.mockResolvedValueOnce({
          data: { ok: false, error_code: code },
          error: null,
        });
        await expect(joinGoalByInviteCode('some_code')).rejects.toMatchObject({ code });
      }

      rpcMock.mockResolvedValueOnce({
        data: { goal_id: GOAL_ID, invite_code: 'code_v1' },
        error: null,
      });
      expect((await getGoalInviteCode(GOAL_ID)).invite_code).toBe('code_v1');

      rpcMock.mockResolvedValueOnce({
        data: { goal_id: GOAL_ID, invite_code: 'code_v2' },
        error: null,
      });
      expect((await rotateGoalInviteCode(GOAL_ID)).invite_code).toBe('code_v2');
    });

    it('creates contribution and enforces rejection reason on review', async () => {
      const proofPath = buildTransferProofPath(GOAL_ID, USER_ID, CONTRIBUTION_ID);
      rpcMock.mockResolvedValueOnce({
        data: {
          id: CONTRIBUTION_ID,
          goal_id: GOAL_ID,
          amount: '500000',
          status: 'pending',
          proof_image_path: proofPath,
          created_at: '2026-12-25T10:10:00Z',
          confirmed_at: null,
        },
        error: null,
      });

      const created = await createGoalContribution({
        goalId: GOAL_ID,
        amount: '500000',
        proofImagePath: proofPath,
        note: 'First deposit',
        contributionId: CONTRIBUTION_ID,
      });
      expect(created.status).toBe('pending');

      await expect(
        reviewGoalContribution({
          contributionId: CONTRIBUTION_ID,
          decision: 'reject',
          rejectionReason: '   ',
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

      rpcMock.mockResolvedValueOnce({
        data: {
          id: CONTRIBUTION_ID,
          goal_id: GOAL_ID,
          status: 'confirmed',
          confirmed_by: USER_ID,
          confirmed_at: '2026-12-25T10:15:00Z',
          rejection_reason: null,
        },
        error: null,
      });

      const reviewed = await reviewGoalContribution({
        contributionId: CONTRIBUTION_ID,
        decision: 'confirm',
      });
      expect(rpcMock).toHaveBeenCalledWith('review_goal_contribution', {
        p_contribution_id: CONTRIBUTION_ID,
        p_decision: 'confirm',
        p_rejection_reason: null,
      });
      expect(reviewed.status).toBe('confirmed');
    });
  });
});
