// Unit test cases for TPL-03 saveManagedTemplate (UTCID01–UTCID08 in the test-case sheet).
const {
  start, stop, manager, copy, editable, saveManagedTemplate, expectError, missingId,
} = require('./helpers/templates');

beforeAll(start);
afterAll(stop);
const save = (user, template, definition, revision = template.revision) => saveManagedTemplate(user.id, template.id, revision, definition);

test('UTCID01: name, description and clauses are saved as unpublished changes', async () => {
  const user = await manager();
  const template = await copy(user);
  const definition = editable(template.definition, { name: 'Mẫu mua nhà đã sửa', description: 'Mẫu dùng cho căn hộ chung cư.' });
  definition.sections[0].body = `${definition.sections[0].body}\nBổ sung cam kết bàn giao đúng hạn.`;
  const saved = await save(user, template, definition);
  expect(saved).toMatchObject({ revision: 1, hasUnpublishedChanges: true, status: 'draft' });
  expect(saved.definition).toMatchObject({ name: 'Mẫu mua nhà đã sửa', description: 'Mẫu dùng cho căn hộ chung cư.' });
  expect(saved.definition.sections[0].body).toContain('Bổ sung cam kết bàn giao đúng hạn.');
});

test('UTCID02: a library category and a new field used in a clause are saved', async () => {
  const user = await manager();
  const template = await copy(user);
  const definition = editable(template.definition, { category: 'Bất động sản' });
  definition.fields.push({ key: 'parkingSlot', label: 'Vị trí chỗ đỗ xe', kind: 'text', required: false, group: 'terms' });
  definition.sections[0].body = `${definition.sections[0].body}\nChỗ đỗ xe: {{parkingSlot}}.`;
  const saved = await save(user, template, definition);
  expect(saved.definition.category).toBe('Bất động sản');
  expect(saved.definition.fields.map((field) => field.key)).toContain('parkingSlot');
});

test('UTCID03: a stale revision is rejected', async () => {
  const user = await manager();
  const template = await copy(user);
  await save(user, template, editable(template.definition, { name: 'Lần lưu đầu' }));
  await expectError(save(user, template, editable(template.definition, { name: 'Lần lưu cũ' })), 'Mẫu đã thay đổi. Hãy tải lại trước khi lưu.', 409);
});

test('UTCID04: the contract type of a template cannot be changed', async () => {
  const user = await manager();
  const template = await copy(user, 'labor');
  const other = await copy(user, 'service');
  await expectError(save(user, template, editable(other.definition)), 'Không thay đổi loại hợp đồng của mẫu đã tạo.', 400);
});

test('UTCID05: an unknown template is not found', async () => {
  const user = await manager();
  const template = await copy(user);
  await expectError(saveManagedTemplate(user.id, missingId(), 0, editable(template.definition)), 'Không tìm thấy mẫu hợp đồng.', 404);
});

test('UTCID06: a field of the built-in template cannot be removed', async () => {
  const user = await manager();
  const template = await copy(user);
  const definition = editable(template.definition);
  const [removed] = definition.fields.splice(definition.fields.findIndex((field) => field.required), 1);
  await expect(save(user, template, definition)).rejects.toThrow(`Phải giữ ô thông tin nền và kiểu dữ liệu: ${removed.label}.`);
});

test('UTCID07: a clause that refers to an unknown field is rejected', async () => {
  const user = await manager();
  const template = await copy(user);
  const definition = editable(template.definition);
  definition.sections[0].body = `${definition.sections[0].body} {{khongTonTai}}`;
  await expect(save(user, template, definition)).rejects.toThrow('Điều khoản tham chiếu ô không tồn tại hoặc sai định dạng: khongTonTai.');
});

test('UTCID08: a new field that no clause uses is rejected', async () => {
  const user = await manager();
  const template = await copy(user);
  const definition = editable(template.definition);
  definition.fields.push({ key: 'unusedNote', label: 'Ghi chú thừa', kind: 'text', required: false, group: 'terms' });
  await expect(save(user, template, definition)).rejects.toThrow('Hãy chèn ô Ghi chú thừa vào ít nhất một điều khoản.');
});
