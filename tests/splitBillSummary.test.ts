import { describe, expect, it } from 'vitest';
import type { SplitBillSummary } from '@/lib/api/splitBills';
import {
  applyOptimisticDeleteBill,
  applyOptimisticParticipantPaid,
  computePendingToCollect,
  formatBillStatusLabel,
  getBillPaidCounts,
} from '@/utils/splitBillSummary';

function makeBill(overrides: Partial<SplitBillSummary> = {}): SplitBillSummary {
  return {
    id: 'bill-1',
    title: 'Kopi Senja',
    host_user_id: 'user-host',
    is_host: true,
    split_mode: 'proportional',
    grand_total: '300000',
    share_enabled: true,
    created_at: '2026-12-28T10:00:00.000Z',
    participants: [
      {
        id: 'p-1',
        user_id: 'user-host',
        guest_name: null,
        display_name_snapshot: 'Host',
        calculated_total: '100000',
        is_paid: false,
        paid_at: null,
      },
      {
        id: 'p-2',
        user_id: 'user-budi',
        guest_name: null,
        display_name_snapshot: 'Budi',
        calculated_total: '120000',
        is_paid: false,
        paid_at: null,
      },
      {
        id: 'p-3',
        user_id: null,
        guest_name: 'Sari',
        display_name_snapshot: 'Sari',
        calculated_total: '80000',
        is_paid: true,
        paid_at: '2026-12-28T11:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('splitBillSummary helpers', () => {
  it('sums unpaid non-host participants across hosted bills using BigInt', () => {
    const bills = [
      makeBill(),
      makeBill({
        id: 'bill-2',
        is_host: true,
        participants: [
          {
            id: 'p-4',
            user_id: null,
            guest_name: 'Dito',
            display_name_snapshot: 'Dito',
            calculated_total: '9000000000000',
            is_paid: false,
            paid_at: null,
          },
        ],
      }),
      makeBill({
        id: 'bill-3',
        host_user_id: 'someone-else',
        is_host: false,
        participants: [
          {
            id: 'p-5',
            user_id: 'user-host',
            guest_name: null,
            display_name_snapshot: 'Host',
            calculated_total: '500000',
            is_paid: false,
            paid_at: null,
          },
        ],
      }),
    ];

    expect(computePendingToCollect(bills, 'user-host')).toEqual({
      total: 9000000120000n,
      unpaidPeopleCount: 2,
      unpaidBillCount: 2,
    });
  });

  it('returns zero when all hosted bills are settled or empty', () => {
    expect(computePendingToCollect([], 'user-host')).toEqual({
      total: 0n,
      unpaidPeopleCount: 0,
      unpaidBillCount: 0,
    });

    const settled = makeBill({
      participants: [
        {
          id: 'p-1',
          user_id: 'user-budi',
          guest_name: null,
          display_name_snapshot: 'Budi',
          calculated_total: '100000',
          is_paid: true,
          paid_at: '2026-12-28T12:00:00.000Z',
        },
      ],
    });
    expect(computePendingToCollect([settled], 'user-host')).toEqual({
      total: 0n,
      unpaidPeopleCount: 0,
      unpaidBillCount: 0,
    });
  });

  it('computes paid counts and status labels', () => {
    const counts = getBillPaidCounts(makeBill());
    expect(counts).toEqual({ paidCount: 1, totalCount: 3, isAllPaid: false });
    expect(formatBillStatusLabel(1, 3)).toBe('1/3 Paid');
    expect(formatBillStatusLabel(3, 3)).toBe('All Paid');
  });

  it('optimistically toggles participant paid status without mutating input', () => {
    const bills = [makeBill()];
    const updated = applyOptimisticParticipantPaid(bills, 'p-2', true, '2026-12-28T13:00:00.000Z');
    expect(updated?.[0]?.participants[1]?.is_paid).toBe(true);
    expect(updated?.[0]?.participants[1]?.paid_at).toBe('2026-12-28T13:00:00.000Z');
    expect(bills[0]?.participants[1]?.is_paid).toBe(false);
    expect(computePendingToCollect(updated ?? [], 'user-host').total).toBe(0n);
  });

  it('optimistically removes a deleted bill', () => {
    const bills = [makeBill({ id: 'bill-1' }), makeBill({ id: 'bill-2' })];
    const updated = applyOptimisticDeleteBill(bills, 'bill-1');
    expect(updated?.map((b) => b.id)).toEqual(['bill-2']);
    expect(bills).toHaveLength(2);
  });
});
