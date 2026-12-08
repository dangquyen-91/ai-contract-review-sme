// Unit test cases for PRIV-02 summarizeSensitiveData (UTCID01–UTCID03 in the test-case sheet).
const { detectSensitiveData, summarizeSensitiveData } = require('../dist/services/ai/redaction.service');
const { SENSITIVE_DATA_TYPES } = require('../dist/models/contractProfile.model');

const ALL = new Set(SENSITIVE_DATA_TYPES);

test('UTCID01: detected values are counted by type', () => {
  const spans = detectSensitiveData('Bên B: Ông Nguyễn Văn An, CCCD 079203001234, điện thoại 0903123456, email an@gmail.com', ALL);
  expect(summarizeSensitiveData(spans)).toEqual({ total: 4, counts: { person_name: 1, national_id: 1, phone: 1, email: 1 } });
});

test('UTCID02: every occurrence is counted, also when the value repeats', () => {
  const spans = detectSensitiveData('Điện thoại 0903123456. Liên hệ lại số 0903123456 hoặc 0912345678.', ALL);
  expect(summarizeSensitiveData(spans)).toEqual({ total: 3, counts: { phone: 3 } });
});

test('UTCID03: nothing detected gives a total of zero', () => {
  expect(summarizeSensitiveData([])).toEqual({ total: 0, counts: {} });
});
