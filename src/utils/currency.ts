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

/**
 * Strips thousand separators and any non-digit characters from currency input.
 * Examples: "1.000.000" -> "1000000", "00500" -> "500", "" -> "".
 */
export function parseRupiahInput(text: string): string {
  const digits = text.replace(/[^\d]/g, '');
  if (digits.length === 0) {
    return '';
  }
  return digits.replace(/^0+(?=\d)/, '');
}

/**
 * Formats a raw digit string into dot-separated thousands for TextInput display.
 * Examples: "" -> "", "0" -> "0", "1000000" -> "1.000.000".
 */
export function formatRupiahInput(raw: string): string {
  const digits = parseRupiahInput(raw);
  if (digits.length === 0) {
    return '';
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
