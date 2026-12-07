// Unit test cases for PBK-03 getPlaybookUnit (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/playbooks');
const { getPlaybookUnit } = require('../dist/services/playbook/playbookUnit.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);

test('UTCID01: a clause playbook is returned with its draft and its published content', async () => {
  const unit = await h.unitOf('clause', 'wages');
  const view = await getPlaybookUnit(unit.id);
  expect(view).toMatchObject({ id: unit.id, kind: 'clause', key: 'wages', title: 'Tiền lương', revision: 0 });
  expect(view.draft).toEqual(h.seedClause('wages'));
  expect(view.published).toEqual(view.draft);
});

test('UTCID02: the facts list is returned as a list of facts', async () => {
  const facts = await getPlaybookUnit((await h.unitOf('facts', 'facts')).id);
  expect(Array.isArray(facts.draft)).toBe(true);
  expect(facts.facts).toBe(h.seed.bundle.facts.length);
});

test('UTCID03: after an edit the draft differs from the published content', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Tiền lương mới' }));
  const view = await getPlaybookUnit((await h.unitOf('clause', 'wages')).id);
  expect(view.draft.title).toBe('Tiền lương mới');
  expect(view.published.title).toBe('Tiền lương');
});

test('UTCID04: a unit never published has no published content', async () => {
  const created = await h.call('post', '/playbook/units', manager, { kind: 'clause', definition: h.newClausePlaybook() });
  expect((await getPlaybookUnit(created.body.data.id)).published).toBeNull();
});

test('UTCID05: an unknown unit is not found, and a malformed id is rejected by the API', async () => {
  await h.expectError(getPlaybookUnit(h.missingId()), 'Không tìm thấy nhóm tiêu chí.', 404);
  expect((await h.call('get', '/playbook/units/abc', manager)).status).toBe(400);
});

test('UTCID06: only a Manager opens a unit', async () => {
  const unit = await h.unitOf('clause', 'wages');
  expect((await h.call('get', `/playbook/units/${unit.id}`, manager)).status).toBe(200);
  expect((await h.call('get', `/playbook/units/${unit.id}`, await h.account('expert'))).status).toBe(403);
});
