// Unit test cases for CON-09 classifyContract (UTCID01–UTCID07 in the test-case sheet).
// The AI model is replaced by a fake that returns the classification.
const h = require('./helpers/contracts');
const { classifyContract } = require('../dist/services/contract/contractClassification.service');

beforeAll(h.start);
afterAll(h.stop);
beforeEach(() => h.llm.generateJson.mockReset());

/** An uploaded contract whose type is not known yet. */
const pending = (space, fields = {}) => h.addContract(space, {
  type: undefined, ourParty: undefined, classification: { status: 'pending' }, ...fields,
});
const answer = (value) => h.llm.generateJson.mockResolvedValueOnce(value);

test('UTCID01: a labor contract of an organization is recognised and its party matched by company name', async () => {
  const w = await h.business('Công ty TNHH Minh Tâm');
  const { contract } = await pending(w);
  answer({ type: 'labor', confidence: 0.92, parties: [{ name: 'Công ty TNHH Minh Tâm', partyCode: 'employer' }, { name: 'Nguyễn Văn An', partyCode: 'employee' }] });
  expect(await classifyContract(contract.id)).toBe('supported');
  const stored = await h.ContractModel.findById(contract._id).lean();
  expect(stored.classification).toMatchObject({ status: 'completed', outcome: 'supported', type: 'labor', ourParty: 'employer', source: 'ai', confidence: 0.92 });
});

test('UTCID02: for a personal labor contract the account is always the employee', async () => {
  const p = await h.personal();
  const { contract } = await pending(p);
  answer({ type: 'labor', confidence: 0.8, parties: [] });
  await classifyContract(contract.id);
  expect((await h.ContractModel.findById(contract._id).lean()).classification).toMatchObject({ type: 'labor', ourParty: 'employee' });
});

test('UTCID03: personal data is masked before the text is sent to the AI', async () => {
  const w = await h.business();
  const { contract } = await pending(w);
  answer({ type: 'labor', confidence: 0.9, parties: [] });
  await classifyContract(contract.id);
  const prompt = h.llm.generateJson.mock.calls[0][0];
  expect(prompt).not.toContain('012345678901');
  expect(prompt).not.toContain('0901234567');
});

test('UTCID04: a contract type the account cannot review is marked as not allowed', async () => {
  const p = await h.personal();
  const { contract } = await pending(p);
  answer({ type: 'sales', confidence: 0.9, parties: [] });
  expect(await classifyContract(contract.id)).toBe('not_allowed_for_account');
  expect((await h.ContractModel.findById(contract._id).lean()).status).toBe('unsupported');
});

test('UTCID05: a document that is not a contract is marked as such', async () => {
  const w = await h.business();
  const { contract } = await pending(w);
  answer({ type: 'not_contract', confidence: 0.95, parties: [] });
  expect(await classifyContract(contract.id)).toBe('not_contract');
});

test('UTCID06: an AI answer in the wrong format fails the classification', async () => {
  const w = await h.business();
  const { contract } = await pending(w);
  answer({ unexpected: true });
  await h.expectError(classifyContract(contract.id), 'AI trả về kết quả phân loại không hợp lệ. Vui lòng thử lại.', 500);
  expect((await h.ContractModel.findById(contract._id).lean()).classification.status).toBe('failed');
});

test('UTCID07: a contract whose text was not extracted cannot be classified', async () => {
  const w = await h.business();
  const { contract } = await pending(w, { version: { extractionStatus: 'failed', extractedText: '' } });
  await h.expectError(classifyContract(contract.id), 'Hợp đồng chưa được đọc nội dung.', 400);
  expect(h.llm.generateJson).not.toHaveBeenCalled();
});
