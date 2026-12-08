// Unit test cases for PBK-08 restorePlaybookUnit (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/playbooks');
const { retirePlaybookUnit, restorePlaybookUnit } = require('../dist/services/playbook/playbookUnit.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const retired = async (kind = 'clause', key = 'wages') => {
  const unit = await h.unitOf(kind, key);
  return retirePlaybookUnit(manager.id, unit.id, unit.revision);
};

test('UTCID01: a Manager brings back a retired playbook; the action is audited', async () => {
  const unit = await retired();
  const response = await h.call('post', `/playbook/units/${unit.id}/restore`, manager, { revision: unit.revision });
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ status: 'active', revision: 2 });
  expect(await h.AuditEventModel.findOne({ action: 'playbook.unit_restore' }).lean()).toMatchObject({ changes: { key: 'wages' } });
});

test('UTCID02: restoring before publishing leaves nothing pending, since the release still holds it', async () => {
  const unit = await retired();
  expect((await restorePlaybookUnit(manager.id, unit.id, unit.revision)).hasUnpublishedChanges).toBe(false);
});

test('UTCID03: a unit that is in use cannot be restored', async () => {
  const unit = await h.unitOf('clause', 'wages');
  await h.expectError(restorePlaybookUnit(manager.id, unit.id, unit.revision), 'Nhóm tiêu chí đang được dùng.', 409, 'PLAYBOOK_UNIT_ACTIVE');
});

test('UTCID04: it cannot come back while another playbook took its clause type', async () => {
  const unit = await retired();
  // While wages is retired, the working time playbook also takes the wages clause type.
  const workingTime = await h.unitOf('clause', 'working_time');
  const draft = h.draftOf(workingTime);
  const saved = await h.call('patch', `/playbook/units/${workingTime.id}`, manager, {
    revision: workingTime.revision, definition: { ...draft, clauseTypes: [...draft.clauseTypes, 'wages'] },
  });
  expect(saved.status).toBe(200);
  await h.expectError(restorePlaybookUnit(manager.id, unit.id, unit.revision),
    `Loại điều khoản đã thuộc nhóm tiêu chí khác: wages (${draft.title}).`, 409, 'PLAYBOOK_CLAUSE_TYPE_TAKEN');
});

test('UTCID05: a stale revision is rejected', async () => {
  const unit = await retired();
  await h.expectError(restorePlaybookUnit(manager.id, unit.id, unit.revision - 1), 'Nhóm tiêu chí vừa được người khác sửa. Vui lòng tải lại.', 409, 'PLAYBOOK_UNIT_CHANGED');
});

test('UTCID06: an unknown unit is not found and other roles cannot restore', async () => {
  await h.expectError(restorePlaybookUnit(manager.id, h.missingId(), 0), 'Không tìm thấy nhóm tiêu chí.', 404);
  const unit = await retired();
  expect((await h.call('post', `/playbook/units/${unit.id}/restore`, await h.account('owner'), { revision: unit.revision })).status).toBe(403);
});
