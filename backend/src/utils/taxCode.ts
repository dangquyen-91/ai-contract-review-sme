/** A tax code without separators, so `0312345673-001` and `0312345673001` are the same company. */
export const taxCodeDigits = (taxCode?: string | null) => (taxCode ?? '').replace(/\D/g, '');

const WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];

/** The 10th digit of a Vietnamese tax code is computed from the first nine; a made-up code rarely matches. */
export function hasValidTaxCheckDigit(taxCode: string) {
  const digits = taxCodeDigits(taxCode);
  // A wrong length is reported by the format check.
  if (digits.length < 10) return true;
  const sum = WEIGHTS.reduce((total, weight, index) => total + weight * Number(digits[index]), 0);
  return 10 - (sum % 11) === Number(digits[9]);
}
