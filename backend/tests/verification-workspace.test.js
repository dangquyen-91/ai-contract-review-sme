// Unit test cases for EXP-10 getExpertWorkspace (UTCID01–UTCID08 in the test-case sheet).
const {
  start, stop, reviewed, requested, claimed, expert, expectError, request, startVerification,
  getExpertWorkspace, decideFinding, returnVerification, ContractModel,
} = require('./helpers/experts');

const PERSON = 'Nguyễn Văn An';

beforeAll(start);
afterAll(stop);

test('UTCID01: the claimed expert sees the contract, clauses and findings with personal data masked', async () => {
  const ctx = await claimed();
  await ContractModel.updateOne({ _id: ctx.contract._id }, { $set: { title: 'HĐLĐ Nguyễn Văn An' } });
  const workspace = await getExpertWorkspace(ctx.expert.id, ctx.review);
  expect(workspace.contract).toMatchObject({ title: 'HĐLĐ Cá nhân 1', type: 'labor', ourParty: 'employee' });
  expect(workspace.document.text).toContain('Ông Cá nhân 1');
  expect(workspace.document.text).not.toContain(PERSON);
  expect(workspace.document.redactionSpans.length).toBeGreaterThan(0);
  expect(workspace.clauses.map((clause) => clause.index)).toEqual([0, 1, 2, 3]);
  expect(workspace.clauses[0].text).not.toContain(PERSON);
  expect(workspace.clauses[0]).not.toHaveProperty('startOffset');
  expect(workspace.findings.map((finding) => [finding.title, finding.clause.index])).toEqual([['Phát hiện số 1', 2], ['Phát hiện số 2', 2]]);
});

test('UTCID02: a waiting request can be previewed by any expert before claiming', async () => {
  const ctx = await requested();
  const workspace = await getExpertWorkspace((await expert()).id, ctx.review);
  expect(workspace.verification.status).toBe('requested');
  expect(workspace.findings).toHaveLength(2);
});

test('UTCID03: the expert actions are listed with their snapshots masked', async () => {
  const ctx = await claimed();
  await decideFinding(ctx.expert.id, ctx.review, ctx.findings[0].id, { verdict: 'adjusted', title: `${PERSON} bị trả lương trễ` });
  const [action] = (await getExpertWorkspace(ctx.expert.id, ctx.review)).actions;
  expect(action).toMatchObject({ action: 'adjust', before: { title: 'Phát hiện số 1' }, after: { title: 'Cá nhân 1 bị trả lương trễ' }, expertId: { name: ctx.expert.name } });
});

test('UTCID04: a request claimed by another expert cannot be opened', async () => {
  const ctx = await claimed();
  await expectError(getExpertWorkspace((await expert()).id, ctx.review), 'Yêu cầu xác minh này do chuyên gia khác phụ trách.', 403);
});

test('UTCID05: an earlier attempt opens the archived workspace of that attempt', async () => {
  const ctx = await claimed();
  await returnVerification(ctx.expert.id, ctx.review, 'Thiếu phụ lục.');
  await request(ctx);
  const archived = await getExpertWorkspace(ctx.expert.id, ctx.review, 1);
  expect(archived).toMatchObject({ historical: true, verification: { status: 'returned', decisionNote: 'Thiếu phụ lục.', attempt: 1 } });
  expect(archived.findings).toHaveLength(2);
});

test('UTCID06: an attempt the expert did not work on is not found', async () => {
  const ctx = await claimed();
  await returnVerification(ctx.expert.id, ctx.review, 'Thiếu phụ lục.');
  await expectError(getExpertWorkspace((await expert()).id, ctx.review, 1), 'Không tìm thấy lần xác minh của bạn.', 404);
  await expectError(getExpertWorkspace(ctx.expert.id, ctx.review, 2), 'Không tìm thấy lần xác minh của bạn.', 404);
});

test('UTCID07: an archived attempt of a deleted contract is no longer available', async () => {
  const ctx = await claimed();
  await returnVerification(ctx.expert.id, ctx.review, 'Thiếu phụ lục.');
  await ContractModel.deleteOne({ _id: ctx.contract._id });
  await expectError(getExpertWorkspace(ctx.expert.id, ctx.review, 1), 'Hợp đồng của lần xác minh này không còn khả dụng.', 404);
});

test('UTCID08: a review never sent to verification has no workspace', async () => {
  const ctx = await reviewed();
  await expectError(getExpertWorkspace((await expert()).id, ctx.review), 'Kết quả rà soát này chưa được gửi xác minh.', 404);
  const deleted = await requested();
  await startVerification(deleted.expert.id, deleted.review);
  await ContractModel.deleteOne({ _id: deleted.contract._id });
  await expectError(getExpertWorkspace(deleted.expert.id, deleted.review), 'Không tìm thấy hợp đồng của yêu cầu xác minh.', 404);
});
