// Unit test cases for TPL-08 previewManagedTemplate (UTCID01–UTCID04 in the test-case sheet).
const { start, stop, editable, getTemplate, previewManagedTemplate } = require('./helpers/templates');
const { studioText } = require('../dist/services/drafting/studioDocument');

beforeAll(start);
afterAll(stop);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
const textOf = (preview) => studioText(preview.document, preview.template);

test('UTCID01: the preview is the contract a user would open, with today as signing date', async () => {
  const preview = previewManagedTemplate(editable(getTemplate('service')));
  expect(preview.template).toMatchObject({ code: 'service', version: getTemplate('service').version });
  const [year, month, day] = today().split('-');
  expect(textOf(preview)).toContain(`${day}/${month}/${year}`);
  expect(textOf(preview)).toContain('HỢP ĐỒNG DỊCH VỤ');
});

test('UTCID02: unsaved clause edits appear in the preview without being saved', async () => {
  const definition = editable(getTemplate('service'));
  definition.sections[0].body = `${definition.sections[0].body}\nNội dung đang soạn chưa lưu.`;
  expect(textOf(previewManagedTemplate(definition))).toContain('Nội dung đang soạn chưa lưu.');
});

test('UTCID03: default values of fields are filled in', async () => {
  const definition = editable(getTemplate('service'));
  const field = definition.fields.find((item) => item.kind === 'text' && !item.defaultValue && !item.required);
  field.defaultValue = 'Không áp dụng mặc định';
  expect(textOf(previewManagedTemplate(definition))).toContain('Không áp dụng mặc định');
});

test('UTCID04: an invalid definition is rejected', async () => {
  const definition = editable(getTemplate('service'), { name: 'X' });
  expect(() => previewManagedTemplate(definition)).toThrow();
});
