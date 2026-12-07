// Unit test cases for DRF-17 assistantHistory (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, business, studioDraft, assistantInput, aiProposes, requestAssistant, assistantHistory, expectError, account, actorOf,
  llm, DraftAssistantProposalModel,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
beforeEach(() => llm.generateJson.mockReset());
/** Stores `count` proposals directly, one second apart. */
const addProposals = (actor, draft, count) => {
  const base = Date.now() - count * 1000;
  return DraftAssistantProposalModel.insertMany(Array.from({ length: count }, (_, i) => ({
    orgId: actor.orgId, draftId: draft.id, createdBy: actor.sub, requestId: `stored-${i + 1}`, baseRevision: 0,
    userMessage: `Yêu cầu ${i + 1}`, assistantMessage: `Trả lời ${i + 1}`, changesJson: JSON.stringify({ fields: [], blocks: [] }),
    createdAt: new Date(base + i * 1000),
  })));
};

test('UTCID01: the proposals of a draft are listed oldest first with their changes and status', async () => {
  const { ownerActor } = await business();
  const { draft, title } = await studioDraft(ownerActor);
  aiProposes({ message: 'Đề xuất 1', blocks: [{ action: 'replace', blockId: title.id, text: 'HỢP ĐỒNG DỊCH VỤ A' }] });
  await requestAssistant(ownerActor, draft.id, assistantInput(draft, { message: 'Yêu cầu một' }));
  aiProposes({ message: 'Đề xuất 2', blocks: [{ action: 'replace', blockId: title.id, text: 'HỢP ĐỒNG DỊCH VỤ B' }] });
  await requestAssistant(ownerActor, draft.id, assistantInput(draft, { message: 'Yêu cầu hai' }));
  const history = await assistantHistory(ownerActor, draft.id);
  expect(history.map((item) => [item.userMessage, item.message, item.status, item.mode])).toEqual([
    ['Yêu cầu một', 'Đề xuất 1', 'pending', 'edit'], ['Yêu cầu hai', 'Đề xuất 2', 'pending', 'edit'],
  ]);
  expect(history[0].changes.blocks[0]).toMatchObject({ before: 'HỢP ĐỒNG DỊCH VỤ', after: 'HỢP ĐỒNG DỊCH VỤ A' });
});

test('UTCID02: the names of the reference files used are shown, not their text', async () => {
  const { ownerActor } = await business();
  const { draft, title } = await studioDraft(ownerActor);
  aiProposes({ blocks: [{ action: 'replace', blockId: title.id, text: 'HỢP ĐỒNG DỊCH VỤ THEO MẪU' }] });
  await requestAssistant(ownerActor, draft.id, assistantInput(draft, { references: [{ name: 'mau-cong-ty.txt', text: 'Nội dung tham khảo riêng' }] }));
  const [item] = await assistantHistory(ownerActor, draft.id);
  expect(item).toMatchObject({ referenceNames: ['mau-cong-ty.txt'], legalSources: [], review: null, blockIds: [] });
  expect(JSON.stringify(item)).not.toContain('Nội dung tham khảo riêng');
});

test('UTCID03: a draft without proposals has an empty history', async () => {
  const { ownerActor } = await business();
  const { draft } = await studioDraft(ownerActor);
  expect(await assistantHistory(ownerActor, draft.id)).toEqual([]);
});

test('UTCID04: only the 50 latest proposals are listed', async () => {
  const { ownerActor } = await business();
  const { draft } = await studioDraft(ownerActor);
  await addProposals(ownerActor, draft, 51);
  const history = await assistantHistory(ownerActor, draft.id);
  expect(history).toHaveLength(50);
  expect([history[0].userMessage, history[49].userMessage]).toEqual(['Yêu cầu 2', 'Yêu cầu 51']);
});

test('UTCID05: another Staff member cannot read the history', async () => {
  const { staffActor, company } = await business();
  const { draft } = await studioDraft(staffActor);
  const colleague = await account('staff', company._id);
  await expectError(assistantHistory(actorOf(colleague, company._id), draft.id), 'Không tìm thấy bản nháp hợp đồng.', 404);
});
