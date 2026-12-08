// Unit test cases for PBK-01 getPlaybookMeta (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/playbooks');
const { getPlaybookMeta } = require('../dist/services/playbook/playbookUnit.service');
const { ContractProfileModel } = require('../dist/models/contractProfile.model');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);

test('UTCID01: the editor gets the check groups, basis kinds, test kinds, condition operators and review statuses', async () => {
  const meta = await getPlaybookMeta();
  expect(meta.checkGroups.map((group) => group.code)).toEqual(expect.arrayContaining(['clarity', 'compliance']));
  expect(meta.checkGroups.every((group) => group.failedLabel)).toBe(true);
  expect(meta.basisKinds.map((kind) => kind.code)).toEqual(['law', 'criterion', 'practice', 'policy']);
  expect(meta.testKinds.map((kind) => kind.kind)).toContain('clause_present');
  expect(meta.conditionOps.map((op) => op.op)).toEqual(['greater_than', 'less_than', 'is_true', 'not_stated']);
  expect(meta.reviewStatuses.map((status) => status.code)).toEqual(['draft', 'approved', 'rejected']);
});

test('UTCID02: field kinds say which are numeric', async () => {
  const kinds = Object.fromEntries((await getPlaybookMeta()).fieldKinds.map((kind) => [kind.code, kind.numeric]));
  expect(kinds).toMatchObject({ money: true, percent: true, days: true, text: false, boolean: false });
});

test('UTCID03: the clause types and contract types come from the taxonomy and the contract profiles, with their parties', async () => {
  const meta = await getPlaybookMeta();
  expect(meta.clauseTypes).toHaveLength(30);
  expect(meta.contractTypes.map((type) => type.code).sort()).toEqual(['housing_purchase', 'labor', 'life_insurance', 'office_lease', 'sales', 'service']);
  expect(meta.contractTypes.find((type) => type.code === 'labor').parties.map((party) => party.code)).toEqual(['employee', 'employer']);
});

test('UTCID04: the facts listed are those of the current facts draft, and the legal sources come from the catalog', async () => {
  const meta = await getPlaybookMeta();
  expect(meta.facts).toHaveLength(h.seed.bundle.facts.length);
  expect(meta.facts[0]).toEqual({ code: h.seed.bundle.facts[0].code, label: h.seed.bundle.facts[0].label });
  expect(meta.legalSources.length).toBeGreaterThan(0);
});

test('UTCID05: with no contract profile and no facts list the lists are empty', async () => {
  const profiles = await ContractProfileModel.find().lean();
  await Promise.all([ContractProfileModel.deleteMany({}), h.PlaybookUnitModel.deleteMany({ kind: 'facts' })]);
  try {
    const meta = await getPlaybookMeta();
    expect(meta.contractTypes).toEqual([]);
    expect(meta.facts).toEqual([]);
  } finally {
    await ContractProfileModel.insertMany(profiles);
  }
});

test('UTCID06: only a Manager reads the editor lists', async () => {
  expect((await h.call('get', '/playbook/meta', manager)).status).toBe(200);
  for (const role of ['administrator', 'expert', 'owner', 'user']) {
    expect((await h.call('get', '/playbook/meta', await h.account(role))).status).toBe(403);
  }
});
