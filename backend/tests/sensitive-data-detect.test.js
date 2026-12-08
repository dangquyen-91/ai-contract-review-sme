// Unit test cases for PRIV-01 detectSensitiveData (UTCID01–UTCID08 in the test-case sheet).
const { detectSensitiveData } = require('../dist/services/ai/redaction.service');
const { SENSITIVE_DATA_TYPES } = require('../dist/models/contractProfile.model');

const ALL = new Set(SENSITIVE_DATA_TYPES);
const found = (text, types = ALL) => detectSensitiveData(text, types).map(({ type, value }) => [type, value]);

test('UTCID01: labelled personal data of a party is detected', () => {
  const text = [
    'Bên B: Ông Nguyễn Văn An',
    'CCCD số: 079203001234, sinh ngày 05/09/1990',
    'Điện thoại: 0903 123 456 - Email: an.nguyen@gmail.com',
    'Số tài khoản: 0071000123456 tại Vietcombank',
    'Địa chỉ thường trú: 12 Lê Lợi, Quận 1, TP. Hồ Chí Minh',
  ].join('\n');
  expect(found(text)).toEqual([
    ['person_name', 'Nguyễn Văn An'],
    ['national_id', '079203001234'],
    ['date_of_birth', '05/09/1990'],
    ['phone', '0903 123 456'],
    ['email', 'an.nguyen@gmail.com'],
    ['bank_account', '0071000123456'],
    ['personal_address', '12 Lê Lợi, Quận 1, TP. Hồ Chí Minh'],
  ]);
});

test('UTCID02: the positions of each value point into the text', () => {
  const text = 'Đại diện: Trần Thị Bình, passport B1234567';
  for (const span of detectSensitiveData(text, ALL)) expect(text.slice(span.start, span.end)).toBe(span.value);
  expect(found(text)).toEqual([['person_name', 'Trần Thị Bình'], ['passport', 'B1234567']]);
});

test('UTCID03: a company named after a party label is not a person', () => {
  expect(found('Bên A: Công ty TNHH Minh Tâm\nĐại diện: CÔNG TY CỔ PHẦN AN BÌNH')).toEqual([]);
});

test('UTCID04: a company tax code is public, a personal tax code is not', () => {
  expect(found('Mã số thuế: 0312345678')).toEqual([]);
  expect(found('Mã số thuế cá nhân: 8012345678')).toEqual([['tax_code', '8012345678']]);
});

test('UTCID05: only the requested types are returned', () => {
  const text = 'Họ tên: Lê Minh Châu, điện thoại 0912345678, email chau@gmail.com';
  expect(found(text, new Set(['phone']))).toEqual([['phone', '0912345678']]);
});

test('UTCID06: numbers that are not Vietnamese phone numbers are ignored', () => {
  expect(found('Mã hồ sơ 0123456789, giá 0.000.000.001 đồng')).toEqual([]);
});

test('UTCID07: a value found by two rules is reported once', () => {
  expect(found('CCCD: 079203001234')).toEqual([['national_id', '079203001234']]);
});

test('UTCID08: a text without personal data has nothing to mask', () => {
  expect(detectSensitiveData('', ALL)).toEqual([]);
  expect(detectSensitiveData('Điều 1. Giá dịch vụ là 50.000.000 đồng.', ALL)).toEqual([]);
});
