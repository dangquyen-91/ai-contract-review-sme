import type { TemplateField } from "@/types/contract-drafts";

/**
 * Formats of the free-text template fields, by field key. Mirrors the backend rules in
 * `backend/src/services/drafting/draftFieldFormats.ts`; keep both in step.
 */
type FieldFormat =
  | 'identifier'
  | 'phone'
  | 'email'
  | 'website'
  | 'bankAccount'
  | 'letters'
  | 'gender'
  | 'reference'
  | 'named';

const FORMATS: Record<string, FieldFormat> = {
  companyTaxCode: 'identifier',
  partnerIdentifier: 'identifier',
  companyPhone: 'phone',
  partnerPhone: 'phone',
  phone: 'phone',
  companyFax: 'phone',
  companyEmail: 'email',
  partnerEmail: 'email',
  companyWebsite: 'website',
  sellerBankAccount: 'bankAccount',
  representative: 'letters',
  generalDirector: 'letters',
  sellerAccountHolder: 'letters',
  sellerBankName: 'letters',
  representativePosition: 'letters',
  partnerPosition: 'letters',
  partnerNationality: 'letters',
  priceInWords: 'letters',
  advanceInWords: 'letters',
  remainingInWords: 'letters',
  salaryInWords: 'letters',
  partnerGender: 'gender',
  reference: 'reference',
  companyName: 'named',
  companyShortName: 'named',
  partnerName: 'named',
  companyAddress: 'named',
  partnerAddress: 'named',
  partnerContactAddress: 'named',
  propertyAddress: 'named',
  signingPlace: 'named',
  deliveryPlace: 'named',
  workplace: 'named',
  companyIdIssuedPlace: 'named',
  partnerIdIssuedPlace: 'named',
};

const compact = (value: string) => value.replace(/[\s.()-]/g, '');
const letterCount = (value: string) => (value.match(/\p{L}/gu) ?? []).length;

/** Placeholder typing such as "jjjj" or "sdfghjk". */
export function looksLikeTestInput(value: string) {
  return (
    /(\p{L})\1{3,}/iu.test(value) ||
    /(^|[^\p{L}])[bcdfghjklmnpqrstvwxz]{6,}(?=$|[^\p{L}])/iu.test(value) ||
    /^(.)\1{7,}$/.test(value)
  );
}

/** Why a free-text field value is malformed, or null when it is fine (or not a text field). */
export function fieldFormatError(
  field: Pick<TemplateField, 'key' | 'label' | 'kind'>,
  raw: string,
): string | null {
  const value = raw.trim();
  if (!value || (field.kind !== 'text' && field.kind !== 'textarea')) return null;
  const label = field.label;
  switch (FORMATS[field.key]) {
    case 'identifier':
      if (!/^[A-Za-z]{0,2}\d{7,13}(-\d{3})?$/.test(value.replace(/\s/g, '')))
        return `${label} chỉ gồm chữ số (mã số thuế 10 hoặc 13 số, căn cước 12 số; hộ chiếu có thể có 1–2 chữ cái đầu)`;
      break;
    case 'phone':
      if (!/^((\+?84|0)\d{8,10}|(1800|1900)\d{4,6})$/.test(compact(value)))
        return `${label} phải là số điện thoại hợp lệ, ví dụ 0901234567`;
      break;
    case 'email':
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return `${label} không đúng định dạng email`;
      break;
    case 'website':
      if (!/^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(value))
        return `${label} không đúng định dạng địa chỉ website, ví dụ www.congty.vn`;
      break;
    case 'bankAccount':
      if (!/^\d{6,20}$/.test(value.replace(/[\s-]/g, ''))) return `${label} chỉ gồm 6–20 chữ số`;
      break;
    case 'letters':
      if (/\d/.test(value) || letterCount(value) < 2 || !/^[\p{L}\s.,'’()–-]+$/u.test(value))
        return `${label} chỉ gồm chữ cái, không chứa chữ số hoặc ký hiệu`;
      break;
    case 'gender':
      if (!/^(nam|nữ)$/iu.test(value)) return `${label} phải là Nam hoặc Nữ`;
      break;
    case 'reference':
      if (!/\d/.test(value) || !/^[\p{L}\d][\p{L}\d/._ -]*$/u.test(value))
        return `${label} cần có chữ số và chỉ gồm chữ, số, dấu "/", "-" hoặc ".", ví dụ 01/2026/HĐDV`;
      break;
    case 'named':
      if (letterCount(value) < 2) return `${label} cần có chữ cái, không chỉ gồm số hoặc ký hiệu`;
      break;
  }
  if (looksLikeTestInput(value)) return `${label} đang chứa ký tự thử, vui lòng nhập nội dung có nghĩa`;
  return null;
}

/** Keyboard and example hint for a field's input, so mobile shows the right keypad. */
export function fieldInputHint(key: string): {
  inputMode?: 'numeric' | 'tel' | 'email' | 'url';
  placeholder?: string;
} {
  switch (FORMATS[key]) {
    case 'identifier':
      return { placeholder: 'Ví dụ: 0312345678 hoặc 079195001234' };
    case 'phone':
      return { inputMode: 'tel', placeholder: 'Ví dụ: 0901234567' };
    case 'email':
      return { inputMode: 'email', placeholder: 'Ví dụ: lienhe@congty.vn' };
    case 'website':
      return { inputMode: 'url', placeholder: 'Ví dụ: www.congty.vn' };
    case 'bankAccount':
      return { inputMode: 'numeric', placeholder: 'Ví dụ: 0123456789' };
    case 'gender':
      return { placeholder: 'Nam hoặc Nữ' };
    case 'reference':
      return { placeholder: 'Ví dụ: 01/2026/HĐDV' };
    default:
      return {};
  }
}
