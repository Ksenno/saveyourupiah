import type { SplitBillSummary } from '@/lib/api/splitBills';

export const splitBillKeys = {
  all: ['splitBills'] as const,
};

function parseBigIntSafe(value: string | null | undefined): bigint {
  if (!value) {
    return 0n;
  }
  const trimmed = value.trim();
  return /^-?\d+$/.test(trimmed) ? BigInt(trimmed) : 0n;
}

export interface PendingToCollectSummary {
  total: bigint;
  unpaidPeopleCount: number;
  unpaidBillCount: number;
}

/**
 * Calculates how much other participants still owe the signed-in host
 * across hosted split bills using exact BigInt arithmetic.
 */
export function computePendingToCollect(
  bills: readonly SplitBillSummary[],
  currentUserId: string | null | undefined,
): PendingToCollectSummary {
  let total = 0n;
  let unpaidPeopleCount = 0;
  let unpaidBillCount = 0;

  for (const bill of bills) {
    if (!bill.is_host) {
      continue;
    }

    let billHasUnpaidOther = false;
    for (const participant of bill.participants) {
      if (participant.is_paid) {
        continue;
      }
      if (currentUserId && participant.user_id === currentUserId) {
        continue;
      }
      const amount = parseBigIntSafe(participant.calculated_total);
      if (amount > 0n) {
        total += amount;
      }
      unpaidPeopleCount += 1;
      billHasUnpaidOther = true;
    }

    if (billHasUnpaidOther) {
      unpaidBillCount += 1;
    }
  }

  return {
    total,
    unpaidPeopleCount,
    unpaidBillCount,
  };
}

export function getBillPaidCounts(bill: Pick<SplitBillSummary, 'participants'>): {
  paidCount: number;
  totalCount: number;
  isAllPaid: boolean;
} {
  const totalCount = bill.participants.length;
  const paidCount = bill.participants.reduce((acc, p) => acc + (p.is_paid ? 1 : 0), 0);
  return {
    paidCount,
    totalCount,
    isAllPaid: totalCount > 0 && paidCount === totalCount,
  };
}

export function formatBillStatusLabel(paidCount: number, totalCount: number): string {
  if (totalCount > 0 && paidCount >= totalCount) {
    return 'All Paid';
  }
  return `${paidCount}/${totalCount} Paid`;
}

export function applyOptimisticParticipantPaid(
  bills: readonly SplitBillSummary[] | undefined,
  participantId: string,
  isPaid: boolean,
  paidAt: string | null = isPaid ? new Date().toISOString() : null,
): SplitBillSummary[] | undefined {
  if (!bills) {
    return bills;
  }
  let changed = false;
  const next = bills.map((bill) => {
    const idx = bill.participants.findIndex((p) => p.id === participantId);
    if (idx === -1) {
      return bill;
    }
    changed = true;
    const updatedParticipants = bill.participants.map((p) =>
      p.id === participantId ? { ...p, is_paid: isPaid, paid_at: paidAt } : p,
    );
    return {
      ...bill,
      participants: updatedParticipants,
    };
  });
  return changed ? next : [...bills];
}

export function applyOptimisticDeleteBill(
  bills: readonly SplitBillSummary[] | undefined,
  billId: string,
): SplitBillSummary[] | undefined {
  if (!bills) {
    return bills;
  }
  return bills.filter((bill) => bill.id !== billId);
}
