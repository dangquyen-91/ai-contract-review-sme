/**
 * Valid sample values for the template text fields that have a format (tax code, phone, email…),
 * so test fixtures pass the format rules checked when a draft is finished.
 */
const SAMPLES = {
  companyTaxCode: '0312345678',
  partnerIdentifier: '012345678901',
  companyPhone: '0901234567',
  partnerPhone: '0912345678',
  phone: '0901234567',
  companyFax: '02812345678',
  companyEmail: 'lienhe@congty.vn',
  partnerEmail: 'doitac@congty.vn',
  companyWebsite: 'www.congty.vn',
  sellerBankAccount: '0123456789',
  reference: '01/2026/HĐ',
  partnerGender: 'Nam',
};

/** The sample for a formatted field, or `fallback` for any other text field. */
const sampleText = (key, fallback) => SAMPLES[key] ?? fallback;

module.exports = { sampleText, DRAFT_TEXT_SAMPLES: SAMPLES };
