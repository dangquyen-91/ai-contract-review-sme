// Unit test cases for PBK-02 listPlaybookUnits (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/playbooks');
const { listPlaybookUnits } = require('../dist/services/playbook/playbookUnit.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);

test('UTCID01: every unit of the seed release is listed, the facts list first, then contract and clause playbooks', async () => {
  const units = await listPlaybookUnits();
  expect(units).toHaveLength(1 + h.seed.bundle.contractPlaybooks.length + h.seed.bundle.clausePlaybooks.length);
  expect(units[0]).toMatchObject({ kind: 'facts', facts: h.seed.bundle.facts.length });
  const kinds = units.map((unit) => unit.kind);
  expect(kinds.lastIndexOf('contract')).toBeLessThan(kinds.indexOf('clause'));
});

test('UTCID02: each unit shows its status, revision, check counts and whether it has unpublished changes', async () => {
  const wages = (await listPlaybookUnits('clause')).find((unit) => unit.key === 'wages');
  const seedWages = h.seedClause('wages');
  expect(wages).toMatchObject({
    title: 'Tiền lương', status: 'active', revision: 0, hasUnpublishedChanges: false, published: true,
    checks: seedWages.checks.length,
    approvedChecks: seedWages.checks.filter((check) => check.review.status === 'approved').length,
  });
});

test('UTCID03: the list can be kept to one kind', async () => {
  const contracts = await listPlaybookUnits('contract');
  expect(contracts.map((unit) => unit.key).sort()).toEqual(['housing_purchase', 'labor', 'life_insurance', 'office_lease', 'sales', 'service']);
  expect(await listPlaybookUnits('facts')).toHaveLength(1);
});

test('UTCID04: a unit edited after publishing is listed with unpublished changes and its new revision', async () => {
  expect((await h.editWages(manager, (draft) => ({ ...draft, title: 'Tiền lương và phụ cấp' }))).status).toBe(200);
  const wages = (await listPlaybookUnits('clause')).find((unit) => unit.key === 'wages');
  expect(wages).toMatchObject({ title: 'Tiền lương và phụ cấp', revision: 1, hasUnpublishedChanges: true });
});

test('UTCID05: an unknown kind is rejected by the API', async () => {
  expect((await h.call('get', '/playbook/units?kind=template', manager)).status).toBe(400);
});

test('UTCID06: only a Manager lists the units', async () => {
  expect((await h.call('get', '/playbook/units', manager)).body.data.length).toBeGreaterThan(0);
  for (const role of ['administrator', 'owner']) {
    expect((await h.call('get', '/playbook/units', await h.account(role))).status).toBe(403);
  }
});
