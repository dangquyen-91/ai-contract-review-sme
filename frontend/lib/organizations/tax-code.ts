const weights = [31, 29, 23, 19, 17, 13, 7, 5, 3];

/** The 10th digit of a Vietnamese tax code is computed from the first nine. Mirrors the backend check. */
export function hasValidTaxCheckDigit(taxCode: string) {
  const digits = taxCode.replace(/\D/g, "");
  // A wrong length is reported by the format check.
  if (digits.length < 10) return true;
  const sum = weights.reduce((total, weight, index) => total + weight * Number(digits[index]), 0);
  return 10 - (sum % 11) === Number(digits[9]);
}
