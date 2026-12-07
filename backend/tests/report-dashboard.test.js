// Unit test cases for RPT-01 getDashboard (UTCID01–UTCID07 in the test-case sheet).
const { start, stop, account, ownerWithCompany, actorOf, actor, expectError, ContractModel, ContractVersionModel } = require('./helpers/admin');
const { getDashboard } = require('../dist/services/dashboard/dashboard.service');

beforeAll(start);
afterAll(stop);
// Issue counts left on a version by its review: a legal violation, another issue, or no issue.
const OUTCOMES = { violation: { violations: 1, total: 1 }, issue: { unclear: 1, total: 1 }, clean: { total: 0 } };
let serial = 0;
async function contract(scopeId, user, status, versions = [], updatedAt) {
  const ownerType = String(scopeId) === user.id ? 'personal' : 'organization';
  const doc = await ContractModel.create({ ownerType, orgId: scopeId, uploadedBy: user._id, title: `Hợp đồng ${++serial}`, status });
  for (const [index, outcome] of versions.entries())
    await ContractVersionModel.create({ contractId: doc._id, versionNumber: index + 1, createdBy: user._id, issueCounts: OUTCOMES[outcome], fileName: `ban-${index + 1}.docx` });
  if (updatedAt) await ContractModel.collection.updateOne({ _id: doc._id }, { $set: { updatedAt } });
  return doc;
}

test('UTCID01: an Owner sees the organization, its contract totals and the latest version issues', async () => {
  const { company, owner } = await ownerWithCompany('Công ty Tổng Quan');
  const saved = await contract(company._id, owner, 'reviewed', ['violation', 'issue']);
  await contract(company._id, owner, 'processing', ['violation']);
  const dashboard = await getDashboard(actorOf(owner, company._id));
  expect(dashboard).toMatchObject({
    contractScopeId: company.id, organization: { id: company.id, name: 'Công ty Tổng Quan' }, totalContracts: 2,
    stats: { processing: 1, reviewed: 1, withViolations: 1 }, role: 'owner', user: { name: owner.name, email: owner.email },
  });
  expect(dashboard.contracts.find((item) => String(item._id) === saved.id)).toMatchObject({ issueCounts: { unclear: 1, total: 1 }, fileName: 'ban-2.docx' });
  expect(dashboard.distribution).toBeUndefined();
});

test('UTCID02: Staff also see how the contracts are spread over states and issue levels', async () => {
  const { company, owner } = await ownerWithCompany();
  const staff = await account('staff', company._id);
  await contract(company._id, owner, 'uploaded');
  await contract(company._id, staff, 'reviewed', ['issue', 'violation']);
  await contract(company._id, staff, 'reviewed', ['issue']);
  await contract(company._id, staff, 'archived', ['clean']);
  const dashboard = await getDashboard(actorOf(staff, company._id));
  expect(dashboard.distribution).toEqual({
    statuses: { uploaded: 1, processing: 0, reviewed: 2, archived: 1 },
    issues: { withViolations: 1, withIssues: 1, noIssues: 1 },
  });
});

test('UTCID03: a personal account sees only its own contracts', async () => {
  const user = await account('user');
  const other = await account('user');
  await contract(user._id, user, 'reviewed', ['clean']);
  await contract(other._id, other, 'reviewed', ['violation']);
  const dashboard = await getDashboard(actorOf(user));
  expect(dashboard).toMatchObject({ contractScopeId: user.id, organization: { id: '', name: 'Tài khoản cá nhân' }, totalContracts: 1, stats: { withViolations: 0 } });
});

test('UTCID04: only the ten most recently changed contracts are listed, but every contract is counted', async () => {
  const { company, owner } = await ownerWithCompany();
  for (let day = 1; day <= 12; day++) await contract(company._id, owner, 'uploaded', [], new Date(Date.UTC(2026, 9, day)));
  const dashboard = await getDashboard(actorOf(owner, company._id));
  expect(dashboard.totalContracts).toBe(12);
  expect(dashboard.contracts).toHaveLength(10);
  expect(new Date(dashboard.contracts[0].updatedAt)).toEqual(new Date(Date.UTC(2026, 9, 12)));
});

test('UTCID05: an empty workspace has zero totals', async () => {
  const user = await account('user');
  expect(await getDashboard(actorOf(user))).toMatchObject({ contracts: [], totalContracts: 0, stats: { processing: 0, reviewed: 0, withViolations: 0 } });
});

test('UTCID06: an organization role without an organization workspace is refused', async () => {
  await expectError(getDashboard(actor('owner')), 'Vui lòng tạo hoặc tham gia tổ chức trước.', 403);
  await expectError(getDashboard(actor('staff')), 'Vui lòng tạo hoặc tham gia tổ chức trước.', 403);
});

test('UTCID07: Administrators, Managers and Experts have no workspace dashboard', async () => {
  for (const role of ['administrator', 'manager', 'expert'])
    await expectError(getDashboard(actor(role)), 'Bạn không có quyền thực hiện thao tác này.', 403);
});
