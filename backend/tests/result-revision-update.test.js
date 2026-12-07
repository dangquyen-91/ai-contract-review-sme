// Unit test cases for RES-04 updateProposedRevision (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, segmentedContract, addFinding, personal, addVersion, missingId, expectError, RiskFindingModel,
} = require('./helpers/segmented');
const { updateProposedRevision } = require('../dist/services/analysis/risk.service');

beforeAll(start);
afterAll(stop);
const REVISION = { originalText: 'trả chậm nhất vào ngày 05', revisedText: 'trả vào ngày 05', reason: 'Nêu rõ ngày trả lương.' };
const saved = async (finding) => (await RiskFindingModel.findById(finding._id)).proposedRevision.toObject();

test('UTCID01: the revised text is changed and the revision is marked as edited', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2, proposedRevision: REVISION });
  const result = await updateProposedRevision(ctx.space.id, ctx.contract.id, finding.id, { revisedText: 'trả vào ngày 05 hằng tháng' });
  expect(result.proposedRevision).toMatchObject({ revisedText: 'trả vào ngày 05 hằng tháng', reason: 'Nêu rõ ngày trả lương.', isEdited: true });
  expect(result.clause).toMatchObject({ index: 2 });
  expect(await saved(finding)).toMatchObject({ revisedText: 'trả vào ngày 05 hằng tháng', isEdited: true });
});

test('UTCID02: only the reason can be changed', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2, proposedRevision: REVISION });
  await updateProposedRevision(ctx.space.id, ctx.contract.id, finding.id, { reason: 'Tránh trả lương chậm.' });
  expect(await saved(finding)).toMatchObject({ revisedText: 'trả vào ngày 05', reason: 'Tránh trả lương chậm.', isEdited: true });
});

test('UTCID03: a finding without a proposed revision cannot be edited', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2 });
  await expectError(
    updateProposedRevision(ctx.space.id, ctx.contract.id, finding.id, { revisedText: 'Nội dung mới' }),
    'Vấn đề này chưa có đề xuất sửa đổi.',
    404,
  );
});

test('UTCID04: a finding of an older version cannot be edited', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2, proposedRevision: REVISION });
  await addVersion(ctx.contract);
  await expectError(
    updateProposedRevision(ctx.space.id, ctx.contract.id, finding.id, { revisedText: 'Nội dung mới' }),
    'Không tìm thấy vấn đề cần xem xét.',
    404,
  );
  expect((await saved(finding)).revisedText).toBe('trả vào ngày 05');
});

test('UTCID05: a finding that does not exist is not found', async () => {
  const ctx = await segmentedContract();
  await expectError(
    updateProposedRevision(ctx.space.id, ctx.contract.id, missingId(), { revisedText: 'Nội dung mới' }),
    'Không tìm thấy vấn đề cần xem xét.',
    404,
  );
});

test('UTCID06: a contract of another account is not found', async () => {
  const ctx = await segmentedContract();
  const finding = await addFinding(ctx, { clauseIndex: 2, proposedRevision: REVISION });
  const stranger = await personal();
  await expectError(
    updateProposedRevision(stranger.id, ctx.contract.id, finding.id, { revisedText: 'Nội dung mới' }),
    'Không tìm thấy hợp đồng.',
    404,
  );
});
