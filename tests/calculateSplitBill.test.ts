import { describe, expect, it } from 'vitest';
import {
  calculateSplitBill,
  MAX_BIGINT,
  SplitCalculationError,
  type SplitMode,
} from '@/utils/calculateSplitBill';

function sumParticipants(result: ReturnType<typeof calculateSplitBill>): bigint {
  return result.participants.reduce((acc, p) => acc + p.calculatedTotal, 0n);
}

// Simple deterministic PRNG (Mulberry32) for repeatable property-based tests
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('calculateSplitBill', () => {
  it('splits one non-divisible item equally across 3 participants using largest remainder', () => {
    const result = calculateSplitBill({
      splitMode: 'proportional',
      taxAmount: '0',
      serviceAmount: '0',
      discountAmount: '0',
      participants: [{ ref: 'p1' }, { ref: 'p2' }, { ref: 'p3' }],
      items: [
        {
          ref: 'i1',
          unitPrice: '10000',
          quantity: 1,
          assignments: [
            { participantRef: 'p1', shareWeight: '1' },
            { participantRef: 'p2', shareWeight: '1' },
            { participantRef: 'p3', shareWeight: '1' },
          ],
        },
      ],
    });

    expect(result.grandTotal).toBe(10000n);
    expect(result.participants.map((p) => p.calculatedTotal)).toEqual([3334n, 3333n, 3333n]);
    expect(sumParticipants(result)).toBe(result.grandTotal);
  });

  it('allocates a shared item with 2:1 weight and deterministic remainder tie-break', () => {
    const result = calculateSplitBill({
      splitMode: 'proportional',
      taxAmount: '0',
      serviceAmount: '0',
      discountAmount: '0',
      participants: [{ ref: 'p1' }, { ref: 'p2' }],
      items: [
        {
          ref: 'i1',
          unitPrice: '10000',
          quantity: 1,
          assignments: [
            { participantRef: 'p1', shareWeight: '2' },
            { participantRef: 'p2', shareWeight: '1' },
          ],
        },
      ],
    });

    // 10000 * 2/3 = 6666.666... -> 6667, 10000 * 1/3 = 3333.333... -> 3333
    expect(result.participants.map((p) => p.calculatedTotal)).toEqual([6667n, 3333n]);
    expect(sumParticipants(result)).toBe(10000n);
  });

  it('includes a zero-subtotal participant in equal tax/service mode but not proportional mode', () => {
    const baseInput = {
      taxAmount: '9000',
      serviceAmount: '6000',
      discountAmount: '0',
      participants: [{ ref: 'p1' }, { ref: 'p2' }, { ref: 'p3' }],
      items: [
        {
          ref: 'i1',
          unitPrice: '100000',
          quantity: 1,
          assignments: [
            { participantRef: 'p1', shareWeight: '1' },
            { participantRef: 'p2', shareWeight: '1' },
          ],
        },
      ],
    };

    const equalResult = calculateSplitBill({ ...baseInput, splitMode: 'equal' });
    expect(equalResult.participants.map((p) => p.calculatedTotal)).toEqual([55000n, 55000n, 5000n]);
    expect(sumParticipants(equalResult)).toBe(115000n);

    const propResult = calculateSplitBill({ ...baseInput, splitMode: 'proportional' });
    expect(propResult.participants.map((p) => p.calculatedTotal)).toEqual([57500n, 57500n, 0n]);
    expect(sumParticipants(propResult)).toBe(115000n);
  });

  it('distributes odd discount remainders proportionally and preserves exact grand total', () => {
    const result = calculateSplitBill({
      splitMode: 'proportional',
      taxAmount: '0',
      serviceAmount: '0',
      discountAmount: '10001',
      participants: [{ ref: 'p1' }, { ref: 'p2' }, { ref: 'p3' }],
      items: [
        {
          ref: 'i1',
          unitPrice: '90000',
          quantity: 1,
          assignments: [
            { participantRef: 'p1', shareWeight: '1' },
            { participantRef: 'p2', shareWeight: '1' },
            { participantRef: 'p3', shareWeight: '1' },
          ],
        },
      ],
    });

    expect(result.grandTotal).toBe(79999n);
    expect(result.participants.map((p) => p.discountShare)).toEqual([3334n, 3334n, 3333n]);
    expect(result.participants.map((p) => p.calculatedTotal)).toEqual([26666n, 26666n, 26667n]);
    expect(sumParticipants(result)).toBe(result.grandTotal);
  });

  it('handles zero tax, service, discount, and zero-priced items', () => {
    const result = calculateSplitBill({
      splitMode: 'equal',
      taxAmount: '0',
      serviceAmount: '0',
      discountAmount: '0',
      participants: [{ ref: 'p1' }, { ref: 'p2' }],
      items: [
        {
          ref: 'i1',
          unitPrice: '0',
          quantity: 2,
          assignments: [{ participantRef: 'p1', shareWeight: '1' }],
        },
      ],
    });

    expect(result.grandTotal).toBe(0n);
    expect(result.participants.map((p) => p.calculatedTotal)).toEqual([0n, 0n]);
  });

  it('handles a single participant bill accurately', () => {
    const result = calculateSplitBill({
      splitMode: 'proportional',
      taxAmount: '7600',
      serviceAmount: '3800',
      discountAmount: '5000',
      expectedSubtotal: '76000',
      participants: [{ ref: 'solo' }],
      items: [
        {
          ref: 'i1',
          unitPrice: '38000',
          quantity: 2,
          assignments: [{ participantRef: 'solo', shareWeight: '1' }],
        },
      ],
    });

    expect(result.subtotal).toBe(76000n);
    expect(result.grandTotal).toBe(82400n);
    expect(result.participants[0]?.calculatedTotal).toBe(82400n);
  });

  it('handles multiple items with mixed quantities, weights, and overlapping assignments', () => {
    const result = calculateSplitBill({
      splitMode: 'proportional',
      taxAmount: '24500',
      serviceAmount: '12250',
      discountAmount: '15000',
      participants: [{ ref: 'ardi' }, { ref: 'bela' }, { ref: 'ciko' }, { ref: 'dina' }],
      items: [
        {
          ref: 'i1',
          unitPrice: '38000',
          quantity: 3,
          assignments: [
            { participantRef: 'ardi', shareWeight: '1' },
            { participantRef: 'bela', shareWeight: '1' },
            { participantRef: 'ciko', shareWeight: '1' },
          ],
        },
        {
          ref: 'i2',
          unitPrice: '55000',
          quantity: 1,
          assignments: [
            { participantRef: 'ardi', shareWeight: '1.5' },
            { participantRef: 'dina', shareWeight: '0.5' },
          ],
        },
        {
          ref: 'i3',
          unitPrice: '28500',
          quantity: 2,
          assignments: [
            { participantRef: 'bela', shareWeight: '1' },
            { participantRef: 'ciko', shareWeight: '1' },
            { participantRef: 'dina', shareWeight: '1' },
          ],
        },
      ],
    });

    expect(result.subtotal).toBe(226000n);
    expect(result.grandTotal).toBe(247750n);
    expect(sumParticipants(result)).toBe(result.grandTotal);
  });

  it('supports large BigInt values and rejects values exceeding PostgreSQL bigint max', () => {
    const largeOk = calculateSplitBill({
      splitMode: 'equal',
      taxAmount: '0',
      serviceAmount: '0',
      discountAmount: '0',
      participants: [{ ref: 'a' }, { ref: 'b' }, { ref: 'c' }],
      items: [
        {
          ref: 'i1',
          unitPrice: '1000000000000',
          quantity: 1,
          assignments: [
            { participantRef: 'a', shareWeight: '1' },
            { participantRef: 'b', shareWeight: '1' },
            { participantRef: 'c', shareWeight: '1' },
          ],
        },
      ],
    });

    expect(sumParticipants(largeOk)).toBe(1000000000000n);

    expect(() =>
      calculateSplitBill({
        splitMode: 'proportional',
        taxAmount: '0',
        serviceAmount: '0',
        discountAmount: '0',
        participants: [{ ref: 'a' }, { ref: 'b' }],
        items: [
          {
            ref: 'i1',
            unitPrice: (MAX_BIGINT + 1n).toString(),
            quantity: 1,
            assignments: [{ participantRef: 'a', shareWeight: '1' }],
          },
        ],
      }),
    ).toThrow(SplitCalculationError);

    expect(() =>
      calculateSplitBill({
        splitMode: 'proportional',
        taxAmount: '0',
        serviceAmount: '0',
        discountAmount: '20000',
        participants: [{ ref: 'a' }],
        items: [
          {
            ref: 'i1',
            unitPrice: '10000',
            quantity: 1,
            assignments: [{ participantRef: 'a', shareWeight: '1' }],
          },
        ],
      }),
    ).toThrow(SplitCalculationError);
  });

  it('maintains exact sum, non-negativity, and repeatability across 250 randomized seeded cases', () => {
    const rng = createRng(20261224);

    for (let trial = 0; trial < 250; trial += 1) {
      const mode: SplitMode = trial % 2 === 0 ? 'proportional' : 'equal';
      const participantCount = 1 + Math.floor(rng() * 10);
      const participants = Array.from({ length: participantCount }, (_, i) => ({
        ref: `p${i + 1}`,
        sortOrder: i,
      }));

      const itemCount = 1 + Math.floor(rng() * 12);
      let subtotal = 0n;
      const items = Array.from({ length: itemCount }, (_, i) => {
        const unitPrice = BigInt(Math.floor(rng() * 250_000));
        const quantity = 1 + Math.floor(rng() * 5);
        subtotal += unitPrice * BigInt(quantity);

        const assignCount = 1 + Math.floor(rng() * participantCount);
        const pool = [...participants];
        const assignments = [];
        for (let a = 0; a < assignCount; a += 1) {
          const pickIdx = Math.floor(rng() * pool.length);
          const picked = pool.splice(pickIdx, 1)[0];
          if (!picked) continue;
          const weightVal = (0.25 + Math.floor(rng() * 12) * 0.25).toFixed(2);
          assignments.push({ participantRef: picked.ref, shareWeight: weightVal });
        }

        return {
          ref: `i${i + 1}`,
          unitPrice: unitPrice.toString(),
          quantity,
          assignments,
        };
      });

      const taxAmount = BigInt(Math.floor(rng() * 50_000));
      const serviceAmount = BigInt(Math.floor(rng() * 25_000));
      const maxDiscount = subtotal + taxAmount + serviceAmount;
      const discountAmount =
        maxDiscount === 0n ? 0n : BigInt(Math.floor(rng() * Number(maxDiscount + 1n)));

      const input = {
        splitMode: mode,
        taxAmount: taxAmount.toString(),
        serviceAmount: serviceAmount.toString(),
        discountAmount: discountAmount.toString(),
        expectedSubtotal: subtotal.toString(),
        participants,
        items,
      };

      const run1 = calculateSplitBill(input);
      const run2 = calculateSplitBill(input);

      expect(run1.grandTotal).toBe(maxDiscount - discountAmount);
      expect(sumParticipants(run1)).toBe(run1.grandTotal);
      for (const p of run1.participants) {
        expect(p.calculatedTotal >= 0n).toBe(true);
      }
      expect(run1.participants.map((p) => p.calculatedTotal)).toEqual(
        run2.participants.map((p) => p.calculatedTotal),
      );
    }
  });
});
