// Unit test cases for PBK-04 createPlaybookUnit (UTCID01–UTCID09 in the test-case sheet).
const h = require('./helpers/playbooks');
const { createPlaybookUnit } = require('../dist/services/playbook/playbookUnit.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);
const create = (definition, kind = 'clause') => h.call('post', '/playbook/units', manager, { kind, definition });

test('UTCID01: a Manager creates a clause playbook for an unused clause type; it waits to be published and is audited', async () => {
  const response = await create(h.newClausePlaybook());
  expect(response.status).toBe(201);
  expect(response.headers.location).toBe(`/api/v1/playbook/units/${response.body.data.id}`);
  expect(response.body.data).toMatchObject({
    kind: 'clause', key: 'data_protection', title: 'Bảo vệ dữ liệu cá nhân', status: 'active', revision: 0,
    hasUnpublishedChanges: true, published: null, checks: 1,
  });
  const event = await h.AuditEventModel.findOne({ action: 'playbook.unit_create' }).lean();
  expect(event).toMatchObject({ actorRole: 'manager', target: { type: 'playbook_unit', label: 'Bảo vệ dữ liệu cá nhân' } });
  expect(event.changes).toMatchObject({ kind: 'clause', key: 'data_protection', checks: { added: ['BMDL-01'] } });
});

test('UTCID02: the service reports the checks and fields it adds', async () => {
  const { unit, changes } = await createPlaybookUnit(manager.id, { kind: 'clause', definition: h.newClausePlaybook('liability', 'TN-01') });
  expect(unit.key).toBe('liability');
  expect(changes.checks).toEqual({ added: ['TN-01'] });
  expect(changes.fields.added.length).toBeGreaterThan(0);
});

test('UTCID03: a definition that does not match the playbook schema is rejected with its issues', async () => {
  const response = await create({ ...h.newClausePlaybook(), checks: 'none' });
  await h.expectError(response, 'Nội dung bản nháp không hợp lệ.', 400, 'PLAYBOOK_DEFINITION_INVALID');
  expect(response.body.error.meta.issues.length).toBeGreaterThan(0);
});

test('UTCID04: a clause playbook without a clause type is rejected', async () => {
  await h.expectError(create({ ...h.newClausePlaybook(), clauseTypes: [] }),
    'Nhóm tiêu chí theo điều khoản phải có ít nhất một loại điều khoản.', 400, 'PLAYBOOK_CLAUSE_TYPES_EMPTY');
});

test('UTCID05: a clause type already owned by another playbook is rejected', async () => {
  await h.expectError(create(h.newClausePlaybook('wages')), 'Loại điều khoản đã thuộc nhóm tiêu chí khác: wages (Tiền lương).', 409, 'PLAYBOOK_CLAUSE_TYPE_TAKEN');
});

test('UTCID06: a check code used by another playbook is rejected', async () => {
  const taken = h.seedClause('wages').checks[0].code;
  await h.expectError(create(h.newClausePlaybook('data_protection', taken)),
    `Mã tiêu chí đã được dùng ở nhóm khác: ${taken} (Tiền lương).`, 409, 'PLAYBOOK_CHECK_CODE_TAKEN');
});

test('UTCID07: the same check code twice in one playbook is rejected', async () => {
  const definition = h.newClausePlaybook();
  definition.checks = [definition.checks[0], definition.checks[0]];
  await h.expectError(create(definition), 'Mã tiêu chí bị lặp: BMDL-01.', 400, 'PLAYBOOK_CHECK_CODE_REPEATED');
});

test('UTCID08: a contract playbook for a contract type that already has one, or that does not exist, is rejected', async () => {
  const labor = JSON.parse(JSON.stringify(h.seed.bundle.contractPlaybooks.find((p) => p.contractType === 'labor')));
  await h.expectError(create(labor, 'contract'), 'Đã có nhóm tiêu chí cho mục này.', 409, 'PLAYBOOK_UNIT_EXISTS');
  await h.expectError(create({ ...labor, contractType: 'loan' }, 'contract'), 'Loại hợp đồng "loan" không tồn tại.', 400, 'PLAYBOOK_CONTRACT_TYPE_UNKNOWN');
});

test('UTCID09: the facts list cannot be created, and only a Manager can create units', async () => {
  expect((await create([], 'facts')).status).toBe(400);
  const owner = await h.account('owner');
  expect((await h.call('post', '/playbook/units', owner, { kind: 'clause', definition: h.newClausePlaybook() })).status).toBe(403);
});
