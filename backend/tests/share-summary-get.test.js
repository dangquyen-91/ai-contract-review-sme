// Unit test cases for SHR-01 getShareSummary (UTCID01–UTCID11 in the test-case sheet).
const {
  start, stop, segmentedContract, completeReview, addFinding, personal, expectError, ContractModel, ContractVersionModel, mongoose,
} = require('./helpers/segmented');
const { getShareSummary } = require('../dist/services/contract/shareSummary.service');

beforeAll(start);
afterAll(stop);
const DONE = { summaryStatus: 'completed', riskDetectionStatus: 'completed', summaryPoints: ['Hợp đồng lao động thời hạn 12 tháng.', 'Lương 15.000.000 đồng mỗi tháng.', 'Điểm tóm tắt thứ ba.'] };
/** A reviewed contract whose summary and findings are stored. */
async function reviewed(version = {}) {
  const ctx = await segmentedContract({ version: { ...DONE, ...version } });
  await completeReview(ctx);
  return ctx;
}
const share = (ctx, expectedUpdatedAt) => getShareSummary(ctx.space.id, ctx.contract.id, expectedUpdatedAt);
const failed = (group, label, title, fields = {}) => ({ checkGroup: group, outcome: 'failed', label, title, ...fields });
const section = (text, heading) => text.split(`${heading}\n`)[1].split('\n\n')[0].split('\n');

test('UTCID01: a reviewed contract gives a redacted summary with type, overview, issues and advice', async () => {
  const ctx = await reviewed();
  await addFinding(ctx, { clauseIndex: 2, recommendations: ['Ghi rõ ngày trả lương cố định.'] });
  const summary = await share(ctx);
  expect(summary).toMatchObject({ redacted: true, issueCounts: { unclear: 1, total: 1 } });
  expect(summary.text).toContain(`TÓM TẮT RÀ SOÁT HỢP ĐỒNG\nLoại hợp đồng: Hợp đồng lao động\nMã tham chiếu: ${ctx.contract.id}\n`);
  expect(section(summary.text, 'TỔNG QUAN')).toEqual([
    '• Hợp đồng lao động thời hạn 12 tháng.', '• Lương 15.000.000 đồng mỗi tháng.', 'Phát hiện 1 vấn đề: 1 chưa rõ ràng.',
  ]);
  expect(section(summary.text, 'VẤN ĐỀ CẦN XỬ LÝ')).toEqual(['1. [Chưa rõ ràng] Thời điểm trả lương chưa rõ']);
  expect(section(summary.text, 'HƯỚNG XỬ LÝ ĐỀ XUẤT')).toEqual(['• Ghi rõ ngày trả lương cố định.']);
  expect(summary.text.endsWith('Nội dung do AI hỗ trợ rà soát, không thay thế ý kiến tư vấn pháp lý.')).toBe(true);
});

test('UTCID02: names, ID numbers and phone numbers are replaced in the summary and the findings', async () => {
  const ctx = await reviewed({ summaryPoints: ['Người lao động Nguyễn Văn An, CCCD 012345678901, điện thoại 0901234567.'] });
  await addFinding(ctx, { clauseIndex: 3, title: 'Nguyễn Văn An có thể bị cho nghỉ không báo trước', recommendations: ['Liên hệ 0901234567 để thương lượng.'] });
  const { text } = await share(ctx);
  for (const value of ['Nguyễn Văn An', '012345678901', '0901234567']) expect(text).not.toContain(value);
  expect(text).toContain('• Người lao động [Thông tin cá nhân], CCCD [Thông tin cá nhân], điện thoại [Thông tin cá nhân].');
  expect(text).toContain('1. [Chưa rõ ràng] [Thông tin cá nhân] có thể bị cho nghỉ không báo trước');
});

test('UTCID03: at most three failed checks are listed, violations first, with the rest counted', async () => {
  const ctx = await reviewed();
  const add = (fields) => addFinding(ctx, { clauseIndex: 2, ...fields });
  await add(failed('drafting', 'Lỗi soạn thảo', 'Lỗi chính tả'));
  await add(failed('clarity', 'Chưa rõ ràng', 'Ngày trả lương chưa rõ'));
  await add(failed('compliance', 'Vi phạm', 'Không báo trước khi chấm dứt', { recommendations: ['Bổ sung thời hạn báo trước.'] }));
  await add(failed('balance', 'Nên thương lượng', 'Phạt vi phạm cao'));
  const { text, issueCounts } = await share(ctx);
  expect(issueCounts).toMatchObject({ violations: 1, unclear: 1, negotiable: 1, drafting: 1, total: 4 });
  expect(section(text, 'VẤN ĐỀ CẦN XỬ LÝ')).toEqual([
    '1. [Vi phạm] Không báo trước khi chấm dứt', '2. [Chưa rõ ràng] Ngày trả lương chưa rõ', '3. [Nên thương lượng] Phạt vi phạm cao',
    'Còn 1 điểm khác trong báo cáo đầy đủ.',
  ]);
  expect(section(text, 'TỔNG QUAN')).toContain('Phát hiện 4 vấn đề: 1 vi phạm, 1 chưa rõ ràng, 1 nên thương lượng, 1 lỗi soạn thảo.');
});

test('UTCID04: referrals and findings the expert rejected are not listed as issues; unverified checks are counted', async () => {
  const ctx = await reviewed();
  await addFinding(ctx, { clauseIndex: 2, outcome: 'referral', checkGroup: 'referral', label: 'Cần chuyên gia', title: 'Thỏa thuận cạnh tranh' });
  await addFinding(ctx, { clauseIndex: 3, title: 'Phát hiện bị bác bỏ', verification: { verdict: 'rejected', verifiedAt: new Date(), verifiedBy: ctx.space.owner._id } });
  await addFinding(ctx, { clauseIndex: 1, outcome: 'unverified', label: 'Chưa xác minh', title: 'Địa điểm làm việc' });
  const { text, issueCounts } = await share(ctx);
  expect(issueCounts).toMatchObject({ total: 0, unverified: 1, referrals: 1 });
  expect(text).not.toContain('Thỏa thuận cạnh tranh');
  expect(text).not.toContain('Phát hiện bị bác bỏ');
  expect(section(text, 'TỔNG QUAN')).toEqual([
    '• Hợp đồng lao động thời hạn 12 tháng.', '• Lương 15.000.000 đồng mỗi tháng.',
    'Không phát hiện vấn đề theo các tiêu chí đã kiểm tra.', '1 điểm chưa xác minh được điều kiện áp dụng.',
  ]);
});

test('UTCID05: without issues the summary says so and gives the default advice', async () => {
  const ctx = await reviewed();
  const { text } = await share(ctx);
  expect(section(text, 'VẤN ĐỀ CẦN XỬ LÝ')).toEqual(['Không có vấn đề nào cần xử lý trong kết quả đã lưu.']);
  expect(section(text, 'HƯỚNG XỬ LÝ ĐỀ XUẤT')).toEqual(['Đối chiếu báo cáo đầy đủ và nội dung hợp đồng trước khi quyết định.']);
});

test('UTCID06: findings of an older review are not counted', async () => {
  const ctx = await reviewed();
  await addFinding(ctx, { clauseIndex: 2, reviewId: new mongoose.Types.ObjectId(), title: 'Phát hiện của lượt cũ' });
  const { text, issueCounts } = await share(ctx);
  expect(issueCounts.total).toBe(0);
  expect(text).not.toContain('Phát hiện của lượt cũ');
});

test('UTCID07: a title of 181 characters is cut to 180 with an ellipsis', async () => {
  const ctx = await reviewed();
  await addFinding(ctx, { clauseIndex: 2, title: `${'a'.repeat(180)}b` });
  const [line] = section((await share(ctx)).text, 'VẤN ĐỀ CẦN XỬ LÝ');
  expect(line).toBe(`1. [Chưa rõ ràng] ${'a'.repeat(180)}…`);
});

test('UTCID08: the summary is given when the contract has not changed since it was loaded', async () => {
  const ctx = await reviewed();
  const { updatedAt } = await ContractModel.findById(ctx.contract._id).lean();
  await expect(share(ctx, updatedAt.toISOString())).resolves.toMatchObject({ redacted: true });
  await expectError(share(ctx, new Date(updatedAt.getTime() - 1000).toISOString()), 'Hợp đồng vừa thay đổi. Vui lòng tải lại kết quả rà soát trước khi chia sẻ.', 409);
});

test('UTCID09: a review that is not finished cannot be shared', async () => {
  const NOT_DONE = 'Vui lòng hoàn tất rà soát trước khi tạo bản tóm tắt để chia sẻ.';
  const running = await reviewed({ riskDetectionStatus: 'processing' });
  await expectError(share(running), NOT_DONE, 409);
  const noSummary = await reviewed({ summaryStatus: 'failed' });
  await expectError(share(noSummary), NOT_DONE, 409);
  const processing = await reviewed();
  await ContractModel.updateOne({ _id: processing.contract._id }, { $set: { status: 'processing' } });
  await expectError(share(processing), NOT_DONE, 409);
});

test('UTCID10: a contract without a confirmed type cannot be shared', async () => {
  const ctx = await reviewed();
  await ContractModel.updateOne({ _id: ctx.contract._id }, { $set: { type: null } });
  await expectError(share(ctx), 'Vui lòng hoàn tất rà soát trước khi tạo bản tóm tắt để chia sẻ.', 409);
});

test('UTCID11: a contract of another account is not found', async () => {
  const ctx = await reviewed();
  const stranger = await personal();
  await expectError(getShareSummary(stranger.id, ctx.contract.id), 'Không tìm thấy hợp đồng.', 404);
  await ContractVersionModel.deleteMany({ contractId: ctx.contract._id });
  await expectError(share(ctx), 'Không tìm thấy phiên bản hợp đồng.', 404);
});
