export const MAX_RECEIPT_BIGINT = 9_223_372_036_854_775_807n;

export interface ReceiptArithmeticItem {
  qty: number;
  unit_price: string;
}

export interface ReceiptArithmeticInput {
  items: ReceiptArithmeticItem[];
  subtotal: string;
  tax_amount: string;
  service_amount: string;
  discount_amount: string;
  grand_total: string;
}

export type ReceiptArithmeticFailureReason =
  | 'INVALID_NUMBER'
  | 'EMPTY_ITEMS'
  | 'ZERO_ITEMS_SUM'
  | 'VALUE_OUT_OF_RANGE'
  | 'SUBTOTAL_MISMATCH'
  | 'DISCOUNT_EXCEEDS_TOTAL'
  | 'GRAND_TOTAL_MISMATCH';

export interface ReceiptArithmeticValidationResult {
  ok: boolean;
  reason?: ReceiptArithmeticFailureReason;
}

const DIGITS_ONLY_RE = /^\d+$/;

function parseWholeRupiah(raw: string): bigint | null {
  if (!DIGITS_ONLY_RE.test(raw)) {
    return null;
  }
  try {
    const value = BigInt(raw);
    if (value < 0n || value > MAX_RECEIPT_BIGINT) {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

export function validateReceiptArithmetic(
  receipt: ReceiptArithmeticInput,
): ReceiptArithmeticValidationResult {
  if (receipt.items.length === 0) {
    return { ok: false, reason: 'EMPTY_ITEMS' };
  }

  let itemsSum = 0n;
  for (const item of receipt.items) {
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > 10_000) {
      return { ok: false, reason: 'VALUE_OUT_OF_RANGE' };
    }
    const price = parseWholeRupiah(item.unit_price);
    if (price === null) {
      return { ok: false, reason: 'INVALID_NUMBER' };
    }
    const lineTotal = price * BigInt(item.qty);
    if (lineTotal > MAX_RECEIPT_BIGINT) {
      return { ok: false, reason: 'VALUE_OUT_OF_RANGE' };
    }
    itemsSum += lineTotal;
    if (itemsSum > MAX_RECEIPT_BIGINT) {
      return { ok: false, reason: 'VALUE_OUT_OF_RANGE' };
    }
  }

  if (itemsSum <= 0n) {
    return { ok: false, reason: 'ZERO_ITEMS_SUM' };
  }

  const subtotal = parseWholeRupiah(receipt.subtotal);
  const tax = parseWholeRupiah(receipt.tax_amount);
  const service = parseWholeRupiah(receipt.service_amount);
  const discount = parseWholeRupiah(receipt.discount_amount);
  const grandTotal = parseWholeRupiah(receipt.grand_total);

  if (
    subtotal === null ||
    tax === null ||
    service === null ||
    discount === null ||
    grandTotal === null
  ) {
    return { ok: false, reason: 'INVALID_NUMBER' };
  }

  if (itemsSum !== subtotal) {
    return { ok: false, reason: 'SUBTOTAL_MISMATCH' };
  }

  const preDiscountTotal = subtotal + tax + service;
  if (preDiscountTotal > MAX_RECEIPT_BIGINT) {
    return { ok: false, reason: 'VALUE_OUT_OF_RANGE' };
  }

  if (discount > preDiscountTotal) {
    return { ok: false, reason: 'DISCOUNT_EXCEEDS_TOTAL' };
  }

  const expectedGrandTotal = preDiscountTotal - discount;
  if (expectedGrandTotal !== grandTotal) {
    return { ok: false, reason: 'GRAND_TOTAL_MISMATCH' };
  }

  return { ok: true };
}
