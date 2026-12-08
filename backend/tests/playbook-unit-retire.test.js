// Unit test cases for PBK-07 retirePlaybookUnit (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/playbooks');
const { retirePlaybookUnit } = require('../dist/services/playbook/playbookUnit.service');
const { loadCandidate } = require('../dist/services/playbook/playbookCandidate.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const retire = async (kind, key, user = manager) => {
  const unit = await h.unitOf(kind, key);
  return h.call('post', `/playbook/units/${unit.id}/retire`, user, { revision: unit.revision });
};

test('UTCID01: a Manager retires a published clause playbook; it waits to be published and is audited', async () => {
  const response = await retire('clause', 'wages');
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ status: 'retired', revision: 1, hasUnpublishedChanges: true });
  expect(await h.AuditEventModel.findOne({ action: 'playbook.unit_retire' }).lean()).toMatchObject({ changes: { kind: 'clause', key: 'wages' } });
});

test('UTCID02: a retired playbook is left out of the next release candidate', async () => {
  await retire('clause', 'wages');
  const { bundle } = await loadCandidate();
  expect(bundle.clausePlaybooks.some((playbook) => playbook.clauseTypes.includes('wages'))).toBe(false);
});

test('UTCID03: a contract playbook can be retired', async () => {
  expect((await retire('contract', 'life_insurance')).body.data.status).toBe('retired');
});

test('UTCID04: a unit already retired cannot be retired again', async () => {
  await retire('clause', 'wages');
  const unit = await h.unitOf('clause', 'wages');
  await h.expectError(retirePlaybookUnit(manager.id, unit.id, unit.revision), 'Nhóm tiêu chí đã được tạm ngừng.', 409, 'PLAYBOOK_UNIT_RETIRED');
});

test('UTCID05: the facts list cannot be retired, and a stale revision is rejected', async () => {
  const facts = await h.unitOf('facts', 'facts');
  await h.expectError(retirePlaybookUnit(manager.id, facts.id, facts.revision), 'Không thể tạm ngừng danh sách điều kiện áp dụng.', 400, 'PLAYBOOK_FACTS_LOCKED');
  const wages = await h.unitOf('clause', 'wages');
  await h.expectError(retirePlaybookUnit(manager.id, wages.id, wages.revision + 1), 'Nhóm tiêu chí vừa được người khác sửa. Vui lòng tải lại.', 409, 'PLAYBOOK_UNIT_CHANGED');
});

test('UTCID06: an unknown unit is not found and other roles cannot retire', async () => {
  await h.expectError(retirePlaybookUnit(manager.id, h.missingId(), 0), 'Không tìm thấy nhóm tiêu chí.', 404);
  expect((await retire('clause', 'wages', await h.account('expert'))).status).toBe(403);
});
