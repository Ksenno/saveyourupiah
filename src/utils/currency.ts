/**
 * Formats a numeric amount into deterministic Indonesian Rupiah display format.
 * Examples: 0 -> "Rp 0", 284500 -> "Rp 284.500", -15000 -> "-Rp 15.000".
 */
export function formatRupiah(amount: number): string {
  const rounded = Math.round(amount);
  const isNegative = rounded < 0;
  const digits = Math.abs(rounded).toString();
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return isNegative ? `-Rp ${formatted}` : `Rp ${formatted}`;
}
