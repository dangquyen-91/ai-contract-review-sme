// Unit test cases for PBK-06 deletePlaybookUnit (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/playbooks');
const { deletePlaybookUnit } = require('../dist/services/playbook/playbookUnit.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const createDraftUnit = async () =>
  (await h.call('post', '/playbook/units', manager, { kind: 'clause', definition: h.newClausePlaybook() })).body.data;
const remove = (id, revision = 0, user = manager) => h.call('delete', `/playbook/units/${id}`, user, { revision });

test('UTCID01: a Manager deletes a unit that was never published; the deletion is audited', async () => {
  const unit = await createDraftUnit();
  const response = await remove(unit.id);
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual({ id: unit.id, kind: 'clause', key: 'data_protection', title: 'Bảo vệ dữ liệu cá nhân' });
  expect(await h.PlaybookUnitModel.exists({ _id: unit.id })).toBeNull();
  expect(await h.AuditEventModel.findOne({ action: 'playbook.unit_delete' }).lean()).toMatchObject({ changes: { kind: 'clause', key: 'data_protection' } });
});

test('UTCID02: after the deletion its clause type can be used again', async () => {
  await deletePlaybookUnit((await createDraftUnit()).id, 0);
  expect((await createDraftUnit()).key).toBe('data_protection');
});

test('UTCID03: a published unit cannot be deleted', async () => {
  const wages = await h.unitOf('clause', 'wages');
  await h.expectError(deletePlaybookUnit(wages.id, wages.revision), 'Nhóm tiêu chí đã được áp dụng nên không thể xoá.', 409, 'PLAYBOOK_UNIT_PUBLISHED');
});

test('UTCID04: the facts list cannot be deleted', async () => {
  const facts = await h.unitOf('facts', 'facts');
  await h.expectError(deletePlaybookUnit(facts.id, facts.revision), 'Không thể xoá danh sách điều kiện áp dụng.', 400, 'PLAYBOOK_FACTS_LOCKED');
});

test('UTCID05: a deletion on an older revision is rejected and keeps the unit', async () => {
  const unit = await createDraftUnit();
  await h.call('patch', `/playbook/units/${unit.id}`, manager, { revision: 0, definition: { ...h.newClausePlaybook(), title: 'Đổi tên' } });
  await h.expectError(deletePlaybookUnit(unit.id, 0), 'Nhóm tiêu chí vừa được người khác sửa. Vui lòng tải lại.', 409, 'PLAYBOOK_UNIT_CHANGED');
  expect(await h.PlaybookUnitModel.exists({ _id: unit.id })).not.toBeNull();
});

test('UTCID06: an unknown unit is not found and other roles cannot delete', async () => {
  await h.expectError(deletePlaybookUnit(h.missingId(), 0), 'Không tìm thấy nhóm tiêu chí.', 404);
  const unit = await createDraftUnit();
  expect((await remove(unit.id, 0, await h.account('owner'))).status).toBe(403);
});
