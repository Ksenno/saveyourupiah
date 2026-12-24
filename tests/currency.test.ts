import { describe, expect, it } from 'vitest';
import { formatRupiah } from '@/utils/currency';

describe('formatRupiah', () => {
  it('formats zero and positive integers with dot thousand separators', () => {
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(formatRupiah(500)).toBe('Rp 500');
    expect(formatRupiah(15000)).toBe('Rp 15.000');
    expect(formatRupiah(284500)).toBe('Rp 284.500');
    expect(formatRupiah(4200000)).toBe('Rp 4.200.000');
  });

  it('formats negative values with leading minus sign', () => {
    expect(formatRupiah(-15000)).toBe('-Rp 15.000');
  });

  it('rounds fractional values defensively', () => {
    expect(formatRupiah(1234.6)).toBe('Rp 1.235');
    expect(formatRupiah(1234.4)).toBe('Rp 1.234');
  });
});
