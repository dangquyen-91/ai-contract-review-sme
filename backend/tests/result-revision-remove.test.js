// Unit test cases for RES-05 removeProposedRevision (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, segmentedContract, addFinding, personal, addVersion, missingId, expectError, RiskFindingModel,
} = require('./helpers/segmented');
const { removeProposedRevision } = require('../dist/services/analysis/risk.service');

beforeAll(start);
afterAll(stop);
const REVISION = { originalText: 'trả chậm nhất vào ngày 05', revisedText: 'trả vào ngày 05', reason: 'Nêu rõ ngày trả lương.' };
const revisionOf = async (finding) => (await RiskFindingModel.findById(finding._id)).proposedRevision;

test('UTCID01: the proposed revision is removed and the finding stays', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2, proposedRevision: REVISION });
  const result = await removeProposedRevision(ctx.space.id, ctx.contract.id, finding.id);
  expect(result.proposedRevision).toBeUndefined();
  expect(result).toMatchObject({ checkCode: 'TL-02', clause: { index: 2 }, citations: [] });
  expect(await revisionOf(finding)).toBeUndefined();
  expect(await RiskFindingModel.exists({ _id: finding._id })).toBeTruthy();
});

test('UTCID02: removing from a finding without a revision succeeds and changes nothing', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2 });
  const result = await removeProposedRevision(ctx.space.id, ctx.contract.id, finding.id);
  expect(result.proposedRevision).toBeUndefined();
});

test('UTCID03: a finding of an older version cannot be changed', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2, proposedRevision: REVISION });
  await addVersion(ctx.contract);
  await expectError(removeProposedRevision(ctx.space.id, ctx.contract.id, finding.id), 'Không tìm thấy vấn đề cần xem xét.', 404);
  expect((await revisionOf(finding)).revisedText).toBe('trả vào ngày 05');
});

test('UTCID04: a finding that does not exist is not found', async () => {
  const ctx = await segmentedContract();
  await expectError(removeProposedRevision(ctx.space.id, ctx.contract.id, missingId()), 'Không tìm thấy vấn đề cần xem xét.', 404);
});

test('UTCID05: a contract of another account is not found', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2, proposedRevision: REVISION });
  const stranger = await personal();
  await expectError(removeProposedRevision(stranger.id, ctx.contract.id, finding.id), 'Không tìm thấy hợp đồng.', 404);
  expect(await revisionOf(finding)).toBeTruthy();
});
