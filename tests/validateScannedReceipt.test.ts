import { describe, expect, it } from 'vitest';
import {
  MAX_RECEIPT_BIGINT,
  validateReceiptArithmetic,
  type ReceiptArithmeticInput,
} from '@/utils/validateScannedReceipt';

function makeValidReceipt(
  overrides: Partial<ReceiptArithmeticInput> = {},
): ReceiptArithmeticInput {
  return {
    items: [
      { qty: 2, unit_price: '12500' },
      { qty: 1, unit_price: '15000' },
    ],
    subtotal: '40000',
    tax_amount: '4000',
    service_amount: '2000',
    discount_amount: '1000',
    grand_total: '45000',
    ...overrides,
  };
}

describe('validateReceiptArithmetic', () => {
  it('accepts a receipt where items sum to subtotal and charges reconcile to grand_total', () => {
    expect(validateReceiptArithmetic(makeValidReceipt())).toEqual({ ok: true });
  });

  it('rejects when sum(qty * unit_price) does not equal subtotal', () => {
    const result = validateReceiptArithmetic(
      makeValidReceipt({
        subtotal: '41000',
        grand_total: '46000',
      }),
    );
    expect(result).toEqual({ ok: false, reason: 'SUBTOTAL_MISMATCH' });
  });

  it('rejects when subtotal + tax + service - discount does not equal grand_total', () => {
    const result = validateReceiptArithmetic(
      makeValidReceipt({
        grand_total: '44500',
      }),
    );
    expect(result).toEqual({ ok: false, reason: 'GRAND_TOTAL_MISMATCH' });
  });

  it('rejects when all item prices are zero (prevents blank/guessed zero fallback)', () => {
    const result = validateReceiptArithmetic({
      items: [{ qty: 2, unit_price: '0' }],
      subtotal: '0',
      tax_amount: '0',
      service_amount: '0',
      discount_amount: '0',
      grand_total: '0',
    });
    expect(result).toEqual({ ok: false, reason: 'ZERO_ITEMS_SUM' });
  });

  it('rejects when discount exceeds subtotal + tax + service', () => {
    const result = validateReceiptArithmetic(
      makeValidReceipt({
        discount_amount: '50000',
        grand_total: '0',
      }),
    );
    expect(result).toEqual({ ok: false, reason: 'DISCOUNT_EXCEEDS_TOTAL' });
  });

  it('rejects empty items array', () => {
    const result = validateReceiptArithmetic(
      makeValidReceipt({
        items: [],
      }),
    );
    expect(result).toEqual({ ok: false, reason: 'EMPTY_ITEMS' });
  });

  it('rejects non-digit monetary strings or out-of-range values', () => {
    expect(
      validateReceiptArithmetic(
        makeValidReceipt({
          subtotal: '40.000',
        }),
      ),
    ).toEqual({ ok: false, reason: 'INVALID_NUMBER' });

    expect(
      validateReceiptArithmetic(
        makeValidReceipt({
          items: [{ qty: 1, unit_price: (MAX_RECEIPT_BIGINT + 1n).toString() }],
        }),
      ),
    ).toEqual({ ok: false, reason: 'INVALID_NUMBER' });
  });
});
