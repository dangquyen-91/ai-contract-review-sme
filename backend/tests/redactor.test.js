// Unit test cases for PRIV-03 createRedactor (UTCID01–UTCID08 in the test-case sheet).
const { createRedactor, placeholderInstruction } = require('../dist/services/ai/redaction.service');
const { SENSITIVE_DATA_TYPES } = require('../dist/models/contractProfile.model');

const SOURCE = 'Bên B: Ông Nguyễn Văn An, CCCD 079203001234, điện thoại 0903123456, STK: 0071000123456, email an@gmail.com.';
const redactor = () => createRedactor(SOURCE, SENSITIVE_DATA_TYPES);

test('UTCID01: personal data is replaced by numbered placeholders', () => {
  const r = redactor();
  expect(r.mask(SOURCE)).toBe('Bên B: Ông [PERSON_1], CCCD [ID_NUMBER_1], điện thoại [PHONE_1], STK: [BANK_ACCOUNT_1], email [EMAIL_1].');
  expect(r.size).toBe(5);
  expect(placeholderInstruction(r)).toContain('[PERSON_1]');
});

test('UTCID02: the same value gets the same placeholder in any later text', () => {
  expect(redactor().mask('Ông Nguyễn Văn An gọi từ số 0903123456.')).toBe('Ông [PERSON_1] gọi từ số [PHONE_1].');
});

test('UTCID03: placeholders in an AI answer are turned back into the real values', () => {
  expect(redactor().unmask('[PERSON_1] nhận lương qua tài khoản [BANK_ACCOUNT_1].'))
    .toBe('Nguyễn Văn An nhận lương qua tài khoản 0071000123456.');
});

test('UTCID04: positions in the masked text map back to the original text', () => {
  const { masked, toOriginalOffset } = redactor().maskWithOffsets(SOURCE);
  const at = masked.indexOf('điện thoại');
  expect(SOURCE.slice(toOriginalOffset(at), toOriginalOffset(at) + 10)).toBe('điện thoại');
  expect(toOriginalOffset(masked.indexOf('[PHONE_1]'))).toBe(SOURCE.indexOf('0903123456'));
});

test('UTCID05: the reading view shows only part of each value', () => {
  const { text, spans } = redactor().maskForDisplay(SOURCE);
  expect(text).toBe('Bên B: Ông Cá nhân 1, CCCD •••• •••• ••••, điện thoại •••• ••• 456, STK: •••• •••• 3456, email a•••@gmail.com.');
  expect(spans.map((s) => s.type)).toEqual(['person_name', 'national_id', 'phone', 'bank_account', 'email']);
});

test('UTCID06: a placeholder split across streamed chunks is still restored', () => {
  const stream = redactor().createStreamUnmasker();
  expect(stream.push('Người lao động là [PER')).toBe('Người lao động là ');
  expect(stream.push('SON_1], số [PHO')).toBe('Nguyễn Văn An, số ');
  expect(stream.flush()).toBe('[PHO');
});

test('UTCID07: a value inside a longer number is not masked', () => {
  expect(redactor().mask('Mã đơn 10903123456 và 0903123456')).toBe('Mã đơn 10903123456 và [PHONE_1]');
});

test('UTCID08: a text without personal data and unknown placeholders stay unchanged', () => {
  const r = createRedactor('Điều 1. Giá dịch vụ là 50.000.000 đồng.', SENSITIVE_DATA_TYPES);
  expect(r.size).toBe(0);
  expect(r.mask('Điều 1. Giá dịch vụ')).toBe('Điều 1. Giá dịch vụ');
  expect(r.unmask('Liên hệ [PHONE_9].')).toBe('Liên hệ [PHONE_9].');
  expect(placeholderInstruction(r)).toBe('');
});
