import { describe, expect, it } from 'vitest';
import { formatRupiah, formatRupiahInput, parseRupiahInput } from '@/utils/currency';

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

describe('formatRupiahInput & parseRupiahInput', () => {
  it('adds dot thousand separators while typing and keeps empty state empty', () => {
    expect(formatRupiahInput('')).toBe('');
    expect(formatRupiahInput('0')).toBe('0');
    expect(formatRupiahInput('500')).toBe('500');
    expect(formatRupiahInput('1000')).toBe('1.000');
    expect(formatRupiahInput('1000000')).toBe('1.000.000');
    expect(formatRupiahInput('1.250.000')).toBe('1.250.000');
    expect(formatRupiahInput('0005000')).toBe('5.000');
  });

  it('strips dots and non-digits cleanly to raw numeric strings', () => {
    expect(parseRupiahInput('')).toBe('');
    expect(parseRupiahInput('0')).toBe('0');
    expect(parseRupiahInput('000')).toBe('0');
    expect(parseRupiahInput('1.000.000')).toBe('1000000');
    expect(parseRupiahInput('Rp 1.250.000')).toBe('1250000');
    expect(parseRupiahInput('00500')).toBe('500');
  });
});
