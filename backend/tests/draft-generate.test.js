// Unit test cases for DRF-08 generateDraft (UTCID01–UTCID11 in the test-case sheet).
const {
  start, stop, business, personal, createDraft, generateDraft, generatedSections, values, expectError, llm, stored, draftingUsed,
  SubscriptionPeriodModel, ContractDraftModel,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
beforeEach(() => llm.generateJson.mockReset());
const generate = (actor, draft, revision = draft.revision) => generateDraft(actor, draft.id, revision);
const apiError = (status) => Object.assign(new Error(`AI error ${status}`), { name: 'ApiError', status });
const reserved = async (orgId) => (await SubscriptionPeriodModel.findOne({ orgId, 'plan.price': { $gt: 0 } }).lean()).draftingReserved;

test('UTCID01: the AI writes the text, the notes are kept and one drafting unit is used', async () => {
  const { ownerActor, company } = await business();
  generatedSections();
  const draft = await createDraft(ownerActor);
  const result = await generate(ownerActor, draft);
  expect(result).toMatchObject({ revision: 1, notes: ['Kiểm tra nội dung trước khi ký.'], generationStartedAt: undefined });
  expect(result.content).toContain('Các bên phối hợp thực hiện và thông báo bằng văn bản');
  expect(result.generatedAt).toBeInstanceOf(Date);
  expect(result.generatedByModel).toBeTruthy();
  expect(await draftingUsed(company.id)).toBe(1);
});

test('UTCID02: personal data is replaced by placeholders before reaching the AI', async () => {
  const { ownerActor } = await business();
  generatedSections();
  const draft = await createDraft(ownerActor);
  await generate(ownerActor, draft);
  const prompt = llm.generateJson.mock.calls[0][0];
  expect(prompt).toContain('[FIELD_partnerName]');
  expect(prompt).not.toContain('Nguyễn Văn Kiểm Thử');
});

test('UTCID03: a personal account uses its own drafting units', async () => {
  const { user, actor } = await personal();
  generatedSections();
  const draft = await createDraft(actor, { code: 'life_insurance' });
  await expect(generate(actor, draft)).resolves.toMatchObject({ revision: 1 });
  const period = await SubscriptionPeriodModel.findOne({ orgId: user._id }).lean();
  expect(period).toMatchObject({ draftingUsed: 1, plan: { code: 'personal_free' } });
});

test('UTCID04: missing required values are listed and no unit is used', async () => {
  const { ownerActor, company } = await business();
  const input = values('service');
  delete input.scope;
  const draft = await createDraft(ownerActor, { input });
  await expectError(generate(ownerActor, draft), 'Vui lòng nhập phạm vi công việc và sản phẩm bàn giao', 400);
  expect(llm.generateJson).not.toHaveBeenCalled();
  expect(await draftingUsed(company.id)).toBe(0);
});

test('UTCID05: problems the AI finds in the values are returned and the unit is given back', async () => {
  const { ownerActor, company } = await business();
  llm.generateJson.mockResolvedValue({ sections: [], notes: [], issues: [{ field: 'scope', message: 'Phạm vi công việc còn chung chung.' }] });
  const draft = await createDraft(ownerActor);
  await expectError(generate(ownerActor, draft), 'Cần chỉnh thông tin trước khi soạn: Phạm vi công việc và sản phẩm bàn giao: Phạm vi công việc còn chung chung.', 400);
  expect(await draftingUsed(company.id)).toBe(0);
  expect(await reserved(company.id)).toBe(0);
});

test('UTCID06: AI limits and timeouts are reported without using a unit', async () => {
  const { ownerActor, company } = await business();
  const draft = await createDraft(ownerActor);
  llm.generateJson.mockRejectedValueOnce(apiError(429));
  await expectError(generate(ownerActor, draft), 'Dịch vụ AI đang đạt giới hạn yêu cầu. Vui lòng thử lại sau ít phút. Yêu cầu này không bị trừ lượt.', 503);
  llm.generateJson.mockRejectedValueOnce(Object.assign(new Error('timeout'), { name: 'TimeoutError' }));
  await expectError(generate(ownerActor, draft), 'AI phản hồi quá thời gian chờ. Vui lòng thử lại. Yêu cầu này không bị trừ lượt.', 504);
  expect(await draftingUsed(company.id)).toBe(0);
  expect((await stored(draft)).generationStartedAt).toBeUndefined();
});

test('UTCID07: a studio draft is edited through the assistant instead', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor, { studio: true });
  await expectError(generate(ownerActor, draft), 'Hãy dùng trợ lý AI bên cạnh văn bản để đề xuất chỉnh sửa.', 400);
});

test('UTCID08: a stale revision is rejected', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  await expectError(generate(ownerActor, draft, 3), 'Bản nháp đã thay đổi. Vui lòng tải lại.', 409);
});

test('UTCID09: a draft already being generated is not generated twice', async () => {
  const { ownerActor } = await business();
  const draft = await createDraft(ownerActor);
  await ContractDraftModel.updateOne({ _id: draft.id }, { $set: { generationStartedAt: new Date() } });
  await expectError(generate(ownerActor, draft), 'Bản nháp đã thay đổi hoặc đang được tạo. Vui lòng tải lại.', 409);
  expect(llm.generateJson).not.toHaveBeenCalled();
});

test('UTCID10: the last drafting unit of the period is used, then generation is refused', async () => {
  const { ownerActor, company } = await business();
  generatedSections();
  await SubscriptionPeriodModel.updateOne({ orgId: company._id, 'plan.price': { $gt: 0 } }, { $set: { draftingUsed: 49 } });
  await generate(ownerActor, await createDraft(ownerActor));
  await expectError(generate(ownerActor, await createDraft(ownerActor)),
    'Không đủ lượt soạn hợp đồng AI. Cần 1 lượt, còn 0 lượt trong kỳ. Vui lòng mua thêm lượt, nâng cấp gói hoặc chờ kỳ tiếp theo.', 403);
});

test('UTCID11: a company without an active business plan cannot generate', async () => {
  const { ownerActor } = await business({ plan: null });
  generatedSections();
  await expectError(generate(ownerActor, await createDraft(ownerActor)), 'Cần gói doanh nghiệp đang hoạt động để soạn hợp đồng bằng AI.', 403);
  expect(llm.generateJson).not.toHaveBeenCalled();
});
