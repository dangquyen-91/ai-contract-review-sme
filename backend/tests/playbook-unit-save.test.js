// Unit test cases for PBK-05 savePlaybookUnit (UTCID01–UTCID10 in the test-case sheet).
const h = require('./helpers/playbooks');
const { savePlaybookUnit } = require('../dist/services/playbook/playbookUnit.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const saveWages = async (change, revision) => {
  const unit = await h.unitOf('clause', 'wages');
  return savePlaybookUnit(manager.id, unit.id, revision ?? unit.revision, change(h.draftOf(unit)));
};

test('UTCID01: a Manager saves a draft change; the revision goes up and the change is audited', async () => {
  const response = await h.editWages(manager, (draft) => ({ ...draft, title: 'Tiền lương và thưởng' }));
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ title: 'Tiền lương và thưởng', revision: 1, hasUnpublishedChanges: true });
  const event = await h.AuditEventModel.findOne({ action: 'playbook.unit_update' }).lean();
  expect(event.changes).toMatchObject({ revision: 1, otherContent: true });
});

test('UTCID02: the changes report the checks added and changed', async () => {
  const { changes } = await saveWages((draft) => ({
    ...draft,
    checks: [{ ...draft.checks[0], title: 'Tiêu đề mới' }, ...draft.checks.slice(1), { ...draft.checks[0], code: 'TL-99' }],
  }));
  expect(changes.checks).toEqual({ added: ['TL-99'], changed: [draft0Code()] });
});
const draft0Code = () => h.seedClause('wages').checks[0].code;

test('UTCID03: saving the published content back clears the unpublished-changes mark', async () => {
  await saveWages((draft) => ({ ...draft, title: 'Tạm' }));
  const { unit } = await saveWages(() => h.seedClause('wages'));
  expect(unit).toMatchObject({ revision: 2, hasUnpublishedChanges: false });
});

test('UTCID04: a check already published cannot be removed or renamed; it can be turned off instead', async () => {
  const code = draft0Code();
  await h.expectError(saveWages((draft) => ({ ...draft, checks: draft.checks.slice(1) })),
    `Không thể xoá hoặc đổi mã tiêu chí đã áp dụng: ${code}. Hãy đặt trạng thái "rejected" để tắt tiêu chí.`, 400, 'PLAYBOOK_CHECK_REMOVED');
  const { unit } = await saveWages((draft) => ({
    ...draft, checks: draft.checks.map((check, i) => (i ? check : { ...check, review: { ...check.review, status: 'rejected' } })),
  }));
  expect(unit.revision).toBe(1);
});

test('UTCID05: a clause playbook must keep the clause type it was created for', async () => {
  await h.expectError(saveWages((draft) => ({ ...draft, clauseTypes: ['working_time_extra'] })), 'Nội dung bản nháp không hợp lệ.', 400, 'PLAYBOOK_DEFINITION_INVALID');
  await h.expectError(saveWages((draft) => ({ ...draft, clauseTypes: ['data_protection'] })),
    'Nhóm tiêu chí phải giữ loại điều khoản "wages" đã dùng để tạo nhóm.', 400, 'PLAYBOOK_CLAUSE_KEY_LOCKED');
});

test('UTCID06: adding a clause type owned by another playbook is rejected', async () => {
  await h.expectError(saveWages((draft) => ({ ...draft, clauseTypes: ['wages', 'probation'] })),
    'Loại điều khoản đã thuộc nhóm tiêu chí khác: probation (Thử việc).', 409, 'PLAYBOOK_CLAUSE_TYPE_TAKEN');
});

test('UTCID07: a contract playbook cannot change its contract type', async () => {
  const unit = await h.unitOf('contract', 'labor');
  await h.expectError(savePlaybookUnit(manager.id, unit.id, unit.revision, { ...h.draftOf(unit), contractType: 'service' }),
    'Không thể đổi loại hợp đồng của nhóm tiêu chí.', 400, 'PLAYBOOK_CONTRACT_TYPE_LOCKED');
});

test('UTCID08: a save made on an older revision is rejected instead of overwriting', async () => {
  await saveWages((draft) => ({ ...draft, title: 'Lần một' }));
  await h.expectError(saveWages((draft) => ({ ...draft, title: 'Lần hai' }), 0),
    'Nhóm tiêu chí vừa được người khác sửa. Vui lòng tải lại trước khi lưu.', 409, 'PLAYBOOK_UNIT_CHANGED');
  expect(h.draftOf(await h.unitOf('clause', 'wages')).title).toBe('Lần một');
});

test('UTCID09: the facts list is saved as a list of facts', async () => {
  const unit = await h.unitOf('facts', 'facts');
  const facts = h.draftOf(unit);
  const { unit: saved } = await savePlaybookUnit(manager.id, unit.id, unit.revision, [...facts, { ...facts[0], code: 'new_fact', label: 'Điều kiện mới' }]);
  expect(saved.facts).toBe(facts.length + 1);
});

test('UTCID10: an unknown unit, a missing revision and other roles are rejected', async () => {
  await h.expectError(savePlaybookUnit(manager.id, h.missingId(), 0, h.seedClause('wages')), 'Không tìm thấy nhóm tiêu chí.', 404);
  const unit = await h.unitOf('clause', 'wages');
  expect((await h.call('patch', `/playbook/units/${unit.id}`, manager, { definition: h.draftOf(unit) })).status).toBe(400);
  expect((await h.call('patch', `/playbook/units/${unit.id}`, await h.account('administrator'), { revision: 0, definition: h.draftOf(unit) })).status).toBe(403);
});
