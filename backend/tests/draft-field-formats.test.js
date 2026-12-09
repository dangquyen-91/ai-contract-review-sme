// Format rules of the template text fields (tax code, phone, email, names…) checked when a draft is finished.
const { fieldFormatError } = require('../dist/services/drafting/draftFieldFormats');
const { inputErrors } = require('../dist/services/drafting/draftInputRules');
const { getTemplate } = require('../dist/services/drafting/templates');

const check = (key, value, kind = 'text') => fieldFormatError({ key, label: 'Mục', kind }, value);

test.each([
  ['companyTaxCode', '0312345678'], ['companyTaxCode', '0312345678-001'], ['companyTaxCode', '079195001234'],
  ['partnerIdentifier', 'C1234567'], ['phone', '0901 234 567'], ['partnerPhone', '+84901234567'],
  ['companyFax', '1900 0000'], ['companyEmail', 'lienhe@congty.vn'], ['companyWebsite', 'https://congty.vn'],
  ['sellerBankAccount', '0123 456 789'], ['representative', 'Bà Trịnh Ngọc Ánh – Tổng Giám đốc'],
  ['priceInWords', 'Mười triệu đồng'], ['partnerGender', 'Nữ'], ['reference', '01/2026/HĐLĐ'],
  ['companyAddress', 'số 300 Võ Văn Tần, phường Bàn Cờ, TP. HCM'], ['partnerName', 'Công ty 3T'],
  ['saturdayHours', '08:00 - 12:00'], ['scope', 'Thiết kế và bàn giao ứng dụng'],
])('accepts %s = %s', (key, value) => {
  expect(check(key, value)).toBeNull();
});

test.each([
  ['companyTaxCode', 'abc123', 'chỉ gồm chữ số'], ['partnerIdentifier', 'MST 0312345678', 'chỉ gồm chữ số'],
  ['phone', '09abc', 'số điện thoại hợp lệ'], ['partnerPhone', '123', 'số điện thoại hợp lệ'],
  ['companyEmail', 'abc@', 'định dạng email'], ['companyWebsite', 'congty', 'địa chỉ website'],
  ['sellerBankAccount', 'abc', '6–20 chữ số'], ['representative', 'Nguyen 123', 'không chứa chữ số'],
  ['salaryInWords', '10 triệu', 'không chứa chữ số'], ['partnerGender', 'x', 'Nam hoặc Nữ'],
  ['reference', 'abc', 'cần có chữ số'], ['companyAddress', '12345', 'cần có chữ cái'],
  ['companyAddress', 'jjjj, Phường Phú Thượng, Thành phố Hà Nội', 'ký tự thử'],
  ['scope', 'sdfghjkl asdf', 'ký tự thử'],
])('rejects %s = %s', (key, value, message) => {
  expect(check(key, value)).toContain(message);
});

test('ignores empty values and fields that are not free text', () => {
  expect(check('companyTaxCode', '   ')).toBeNull();
  expect(check('price', 'abc', 'number')).toBeNull();
});

test('formats are enforced when the draft is finished, not on temporary saves', () => {
  const template = getTemplate('service');
  const input = { companyTaxCode: 'abc', reference: 'không có' };
  expect(inputErrors('service', input, false, template)).toEqual([]);
  const errors = inputErrors('service', input, true, template);
  expect(errors).toContain('Mã số thuế doanh nghiệp chỉ gồm chữ số (mã số thuế 10 hoặc 13 số, căn cước 12 số; hộ chiếu có thể có 1–2 chữ cái đầu)');
  expect(errors.some((error) => error.includes('Số hợp đồng cần có chữ số'))).toBe(true);
});
