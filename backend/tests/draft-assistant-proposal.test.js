// Unit test cases for DRF-10 actOnProposal (UTCID01–UTCID07 in the test-case sheet).
const {
  start, stop, business, studioDraft, assistantInput, aiProposes, requestAssistant, actOnProposal, updateDraft, expectError, missingId,
  llm, DraftAssistantProposalModel,
} = require('./helpers/drafts');

beforeAll(start);
afterAll(stop);
beforeEach(() => llm.generateJson.mockReset());
const NOT_CURRENT = 'Đề xuất không còn phù hợp. Vui lòng yêu cầu đề xuất mới.';
/** A studio draft with one pending proposal from the assistant. */
async function proposed(proposal) {
  const ctx = await business();
  const studio = await studioDraft(ctx.ownerActor);
  aiProposes(proposal ?? { blocks: [{ action: 'replace', blockId: studio.title.id, text: 'HỢP ĐỒNG DỊCH VỤ PHẦN MỀM' }] });
  const pending = await requestAssistant(ctx.ownerActor, studio.draft.id, assistantInput(studio.draft));
  return { ...ctx, ...studio, pending };
}
const statusOf = async (proposal) => (await DraftAssistantProposalModel.findById(proposal.id).lean()).status;

test('UTCID01: applying a block proposal changes the document and raises the revision', async () => {
  const { ownerActor, draft, pending } = await proposed();
  const result = await actOnProposal(ownerActor, draft.id, pending.id, 0, 'apply');
  expect(result.revision).toBe(1);
  expect(result.content).toContain('HỢP ĐỒNG DỊCH VỤ PHẦN MỀM');
  expect(await statusOf(pending)).toBe('applied');
});

test('UTCID02: applying a field proposal changes the value everywhere it appears', async () => {
  const { ownerActor, draft, pending } = await proposed({ fields: [{ key: 'partnerName', value: 'Công ty TNHH Đối Tác Mới' }] });
  const result = await actOnProposal(ownerActor, draft.id, pending.id, 0, 'apply');
  expect(result.input.partnerName).toBe('Công ty TNHH Đối Tác Mới');
  expect(result.content).toContain('Công ty TNHH Đối Tác Mới');
  expect(result.content).not.toContain('Nguyễn Văn Kiểm Thử');
});

test('UTCID03: dismissing a proposal leaves the draft unchanged', async () => {
  const { ownerActor, draft, pending } = await proposed();
  const result = await actOnProposal(ownerActor, draft.id, pending.id, 0, 'dismiss');
  expect(result).toMatchObject({ revision: 0, content: draft.content });
  expect(await statusOf(pending)).toBe('dismissed');
});

test('UTCID04: applying a proposal again returns the draft without changing it twice', async () => {
  const { ownerActor, draft, pending } = await proposed();
  await actOnProposal(ownerActor, draft.id, pending.id, 0, 'apply');
  expect((await actOnProposal(ownerActor, draft.id, pending.id, 0, 'apply')).revision).toBe(1);
});

test('UTCID05: a proposal made for an older revision cannot be applied', async () => {
  const { ownerActor, draft, pending } = await proposed();
  const saved = await updateDraft(ownerActor, draft.id, { revision: 0, title: 'Tên mới', ourParty: draft.ourParty, input: draft.input, content: draft.content, document: draft.document });
  await expectError(actOnProposal(ownerActor, draft.id, pending.id, saved.revision, 'apply'), NOT_CURRENT, 409);
});

test('UTCID06: a dismissed proposal cannot be applied', async () => {
  const { ownerActor, draft, pending } = await proposed();
  await actOnProposal(ownerActor, draft.id, pending.id, 0, 'dismiss');
  await expectError(actOnProposal(ownerActor, draft.id, pending.id, 0, 'apply'), NOT_CURRENT, 409);
});

test('UTCID07: an unknown proposal or a proposal of another draft is not found', async () => {
  const { ownerActor, draft } = await proposed();
  await expectError(actOnProposal(ownerActor, draft.id, missingId(), 0, 'apply'), 'Không tìm thấy đề xuất.', 404);
  const other = await studioDraft(ownerActor);
  const { pending } = await proposed();
  await expectError(actOnProposal(ownerActor, other.draft.id, pending.id, 0, 'apply'), 'Không tìm thấy đề xuất.', 404);
});
