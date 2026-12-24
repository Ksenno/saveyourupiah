export type SplitMode = 'proportional' | 'equal';

export type SplitCalculationErrorCode =
  | 'INVALID_ARGUMENT'
  | 'INVALID_ASSIGNMENT'
  | 'BILL_TOTAL_MISMATCH';

export class SplitCalculationError extends Error {
  readonly code: SplitCalculationErrorCode;

  constructor(code: SplitCalculationErrorCode, message: string) {
    super(message);
    this.name = 'SplitCalculationError';
    this.code = code;
  }
}

export interface SplitParticipantInput {
  ref: string;
  sortOrder?: number;
}

export interface SplitAssignmentInput {
  participantRef: string;
  shareWeight: string | number;
}

export interface SplitItemInput {
  ref: string;
  name?: string;
  unitPrice: bigint | string;
  quantity: number;
  assignments: SplitAssignmentInput[];
}

export interface SplitCalculationInput {
  splitMode: SplitMode;
  taxAmount: bigint | string;
  serviceAmount: bigint | string;
  discountAmount: bigint | string;
  expectedSubtotal?: bigint | string;
  participants: SplitParticipantInput[];
  items: SplitItemInput[];
}

export interface SplitParticipantResult {
  ref: string;
  sortOrder: number;
  itemSubtotal: bigint;
  taxShare: bigint;
  serviceShare: bigint;
  discountShare: bigint;
  calculatedTotal: bigint;
}

export interface SplitCalculationResult {
  subtotal: bigint;
  taxAmount: bigint;
  serviceAmount: bigint;
  discountAmount: bigint;
  grandTotal: bigint;
  participants: SplitParticipantResult[];
}

export const MAX_BIGINT = 9_223_372_036_854_775_807n;
const MAX_QUANTITY = 10_000;
const WEIGHT_SCALE = 1_000_000n;
const MAX_WEIGHT_INTEGER = 999_999n;
const INTEGER_STRING_RE = /^\d+$/;
const WEIGHT_STRING_RE = /^\d+(\.\d{1,6})?$/;

function parseNonNegativeBigInt(value: bigint | string, fieldName: string): bigint {
  let result: bigint;
  if (typeof value === 'bigint') {
    result = value;
  } else {
    const trimmed = value.trim();
    if (!INTEGER_STRING_RE.test(trimmed)) {
      throw new SplitCalculationError(
        'INVALID_ARGUMENT',
        `${fieldName} must be a non-negative integer string.`,
      );
    }
    result = BigInt(trimmed);
  }
  if (result < 0n) {
    throw new SplitCalculationError('INVALID_ARGUMENT', `${fieldName} cannot be negative.`);
  }
  if (result > MAX_BIGINT) {
    throw new SplitCalculationError(
      'INVALID_ARGUMENT',
      `${fieldName} exceeds maximum supported integer.`,
    );
  }
  return result;
}

function parsePositiveWeightScaled(value: string | number): bigint {
  const raw = typeof value === 'number' ? value.toString() : value.trim();
  if (!WEIGHT_STRING_RE.test(raw)) {
    throw new SplitCalculationError(
      'INVALID_ASSIGNMENT',
      'shareWeight must be a positive decimal with up to 6 fractional digits.',
    );
  }
  const [intPart = '0', fracPart = ''] = raw.split('.');
  const intVal = BigInt(intPart);
  if (intVal > MAX_WEIGHT_INTEGER) {
    throw new SplitCalculationError('INVALID_ASSIGNMENT', 'shareWeight exceeds supported limit.');
  }
  const paddedFrac = fracPart.padEnd(6, '0');
  const scaled = intVal * WEIGHT_SCALE + BigInt(paddedFrac);
  if (scaled <= 0n) {
    throw new SplitCalculationError('INVALID_ASSIGNMENT', 'shareWeight must be greater than zero.');
  }
  return scaled;
}

interface WeightedEntry {
  ref: string;
  sortOrder: number;
  weight: bigint;
}

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function allocateByWeights(total: bigint, entries: WeightedEntry[]): Map<string, bigint> {
  const allocations = new Map<string, bigint>();
  for (const entry of entries) {
    allocations.set(entry.ref, 0n);
  }
  if (total === 0n || entries.length === 0) {
    return allocations;
  }

  let totalWeight = 0n;
  for (const entry of entries) {
    totalWeight += entry.weight;
  }
  if (totalWeight <= 0n) {
    throw new SplitCalculationError(
      'INVALID_ASSIGNMENT',
      'Total allocation weight must be greater than zero.',
    );
  }

  const parts = entries.map((entry) => {
    const numerator = total * entry.weight;
    const floorShare = numerator / totalWeight;
    const remainder = numerator % totalWeight;
    return {
      ref: entry.ref,
      sortOrder: entry.sortOrder,
      floorShare,
      remainder,
    };
  });

  let allocatedSum = 0n;
  for (const part of parts) {
    allocatedSum += part.floorShare;
    allocations.set(part.ref, part.floorShare);
  }

  let leftover = total - allocatedSum;
  if (leftover > 0n) {
    parts.sort((a, b) => {
      if (a.remainder !== b.remainder) {
        return a.remainder > b.remainder ? -1 : 1;
      }
      if (a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }
      return compareText(a.ref, b.ref);
    });

    for (let i = 0; i < parts.length && leftover > 0n; i += 1) {
      const target = parts[i];
      if (!target) continue;
      allocations.set(target.ref, (allocations.get(target.ref) ?? 0n) + 1n);
      leftover -= 1n;
    }
  }

  return allocations;
}

export function calculateSplitBill(input: SplitCalculationInput): SplitCalculationResult {
  if (input.splitMode !== 'proportional' && input.splitMode !== 'equal') {
    throw new SplitCalculationError('INVALID_ARGUMENT', 'Unsupported split mode.');
  }

  if (input.participants.length < 1 || input.participants.length > 30) {
    throw new SplitCalculationError(
      'INVALID_ARGUMENT',
      'Participants must contain between 1 and 30 entries.',
    );
  }

  if (input.items.length < 1 || input.items.length > 100) {
    throw new SplitCalculationError(
      'INVALID_ARGUMENT',
      'Items must contain between 1 and 100 entries.',
    );
  }

  const participants = input.participants.map((p, index) => {
    const ref = p.ref.trim();
    if (!ref) {
      throw new SplitCalculationError('INVALID_ARGUMENT', 'Participant ref cannot be empty.');
    }
    return { ref, sortOrder: p.sortOrder ?? index };
  });

  const participantMap = new Map<string, { ref: string; sortOrder: number }>();
  for (const p of participants) {
    if (participantMap.has(p.ref)) {
      throw new SplitCalculationError('INVALID_ARGUMENT', `Duplicate participant ref: ${p.ref}`);
    }
    participantMap.set(p.ref, p);
  }

  const taxAmount = parseNonNegativeBigInt(input.taxAmount, 'taxAmount');
  const serviceAmount = parseNonNegativeBigInt(input.serviceAmount, 'serviceAmount');
  const discountAmount = parseNonNegativeBigInt(input.discountAmount, 'discountAmount');

  const itemSubtotals = new Map<string, bigint>();
  for (const p of participants) {
    itemSubtotals.set(p.ref, 0n);
  }

  let subtotal = 0n;
  for (const item of input.items) {
    const unitPrice = parseNonNegativeBigInt(item.unitPrice, `item(${item.ref}).unitPrice`);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_QUANTITY) {
      throw new SplitCalculationError(
        'INVALID_ARGUMENT',
        `item(${item.ref}).quantity must be an integer between 1 and ${MAX_QUANTITY}.`,
      );
    }

    const lineTotal = unitPrice * BigInt(item.quantity);
    if (lineTotal > MAX_BIGINT) {
      throw new SplitCalculationError('INVALID_ARGUMENT', 'Line total exceeds supported integer.');
    }

    subtotal += lineTotal;
    if (subtotal > MAX_BIGINT) {
      throw new SplitCalculationError('INVALID_ARGUMENT', 'Subtotal exceeds supported integer.');
    }

    if (item.assignments.length < 1) {
      throw new SplitCalculationError(
        'INVALID_ASSIGNMENT',
        `Item "${item.name ?? item.ref}" must be assigned to at least one participant.`,
      );
    }

    const seenOnItem = new Set<string>();
    const weightedEntries: WeightedEntry[] = [];
    for (const assignment of item.assignments) {
      const ref = assignment.participantRef.trim();
      const participant = participantMap.get(ref);
      if (!participant) {
        throw new SplitCalculationError(
          'INVALID_ASSIGNMENT',
          `Unknown participant ref "${ref}" on item "${item.name ?? item.ref}".`,
        );
      }
      if (seenOnItem.has(ref)) {
        throw new SplitCalculationError(
          'INVALID_ASSIGNMENT',
          `Duplicate assignment for participant "${ref}" on item "${item.name ?? item.ref}".`,
        );
      }
      seenOnItem.add(ref);
      weightedEntries.push({
        ref: participant.ref,
        sortOrder: participant.sortOrder,
        weight: parsePositiveWeightScaled(assignment.shareWeight),
      });
    }

    const itemAllocation = allocateByWeights(lineTotal, weightedEntries);
    for (const [ref, share] of itemAllocation.entries()) {
      itemSubtotals.set(ref, (itemSubtotals.get(ref) ?? 0n) + share);
    }
  }

  if (input.expectedSubtotal !== undefined) {
    const expected = parseNonNegativeBigInt(input.expectedSubtotal, 'expectedSubtotal');
    if (expected !== subtotal) {
      throw new SplitCalculationError(
        'BILL_TOTAL_MISMATCH',
        'Header subtotal does not match the sum of line items.',
      );
    }
  }

  const grossTotal = subtotal + taxAmount + serviceAmount;
  if (discountAmount > grossTotal) {
    throw new SplitCalculationError(
      'BILL_TOTAL_MISMATCH',
      'Discount cannot exceed subtotal plus tax and service.',
    );
  }
  const grandTotal = grossTotal - discountAmount;
  if (grandTotal > MAX_BIGINT) {
    throw new SplitCalculationError('INVALID_ARGUMENT', 'Grand total exceeds supported integer.');
  }

  const equalWeights: WeightedEntry[] = participants.map((p) => ({
    ref: p.ref,
    sortOrder: p.sortOrder,
    weight: 1n,
  }));

  const chargeWeights: WeightedEntry[] =
    input.splitMode === 'equal' || subtotal === 0n
      ? equalWeights
      : participants.map((p) => ({
          ref: p.ref,
          sortOrder: p.sortOrder,
          weight: itemSubtotals.get(p.ref) ?? 0n,
        }));

  const taxShares = allocateByWeights(taxAmount, chargeWeights);
  const serviceShares = allocateByWeights(serviceAmount, chargeWeights);

  const preDiscountBases = new Map<string, bigint>();
  let totalPreDiscount = 0n;
  for (const p of participants) {
    const base =
      (itemSubtotals.get(p.ref) ?? 0n) +
      (taxShares.get(p.ref) ?? 0n) +
      (serviceShares.get(p.ref) ?? 0n);
    preDiscountBases.set(p.ref, base);
    totalPreDiscount += base;
  }

  const discountWeights: WeightedEntry[] =
    totalPreDiscount === 0n
      ? equalWeights
      : participants.map((p) => ({
          ref: p.ref,
          sortOrder: p.sortOrder,
          weight: preDiscountBases.get(p.ref) ?? 0n,
        }));

  const discountShares = allocateByWeights(discountAmount, discountWeights);

  const results: SplitParticipantResult[] = participants.map((p) => {
    const itemSubtotal = itemSubtotals.get(p.ref) ?? 0n;
    const taxShare = taxShares.get(p.ref) ?? 0n;
    const serviceShare = serviceShares.get(p.ref) ?? 0n;
    const discountShare = discountShares.get(p.ref) ?? 0n;
    const calculatedTotal = itemSubtotal + taxShare + serviceShare - discountShare;
    if (calculatedTotal < 0n) {
      throw new SplitCalculationError(
        'BILL_TOTAL_MISMATCH',
        'Calculated participant total cannot be negative.',
      );
    }
    return {
      ref: p.ref,
      sortOrder: p.sortOrder,
      itemSubtotal,
      taxShare,
      serviceShare,
      discountShare,
      calculatedTotal,
    };
  });

  const sumTotals = results.reduce((acc, row) => acc + row.calculatedTotal, 0n);
  if (sumTotals !== grandTotal) {
    throw new SplitCalculationError(
      'BILL_TOTAL_MISMATCH',
      'Sum of participant totals does not equal grand total.',
    );
  }

  return {
    subtotal,
    taxAmount,
    serviceAmount,
    discountAmount,
    grandTotal,
    participants: results,
  };
}
