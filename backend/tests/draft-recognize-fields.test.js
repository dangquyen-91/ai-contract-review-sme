// An uploaded contract: completing it needs only the fields placed in its text, and the AI can fill
// the template fields from that text (recognizeDraftFields).
const {
  start, stop, business, importDraft, decideDraft, upload, expectError, llm, draftingUsed, stored,
} = require('./helpers/drafts');
const { recognizeDraftFields } = require('../dist/services/drafting/fieldRecognition.service');

beforeAll(start);
afterAll(stop);
beforeEach(() => llm.generateJson.mockReset());

const TEXT = [
  'HỢP ĐỒNG DỊCH VỤ BẢO TRÌ',
  'Số: 12/2026/HĐDV',
  'Hôm nay, ngày 01/12/2026, tại Thành phố Hồ Chí Minh, chúng tôi gồm:',
  'BÊN B: CÔNG TY TNHH ĐỐI TÁC SAO MAI',
  'Điều 1. Bên A bảo trì hệ thống máy chủ cho Bên B mỗi tháng, bao gồm kiểm tra phần cứng, cập nhật phần mềm và sao lưu dữ liệu.',
  'Điều 2. Phí bảo trì là 5.000.000 đồng mỗi tháng, thanh toán trước ngày 05 hằng tháng bằng chuyển khoản.',
].join('\n');
const imported = async (actor) => importDraft(actor, { templateCode: 'service', ourParty: 'provider' }, upload('bao-tri.txt', TEXT));
const fieldsOf = (draft) => {
  const nodes = [];
  const walk = (node) => {
    if (node.type === 'templateField') nodes.push(node.attrs);
    node.content?.forEach(walk);
  };
  walk(draft.document);
  return nodes;
};

test('an uploaded contract is marked as uploaded and can be completed without filling the template fields', async () => {
  const { ownerActor } = await business();
  const draft = await imported(ownerActor);
  expect(draft.uploaded).toBe(true);
  expect(fieldsOf(draft)).toEqual([]);
  await expect(decideDraft(ownerActor, draft.id, draft.revision, 'approve', '')).resolves.toMatchObject({ status: 'approved' });
});

test('the AI fills the fields it finds, places them where the text shows them and uses one drafting unit', async () => {
  const { ownerActor, company } = await business();
  const draft = await imported(ownerActor);
  const before = await draftingUsed(company.id);
  llm.generateJson.mockResolvedValue({ fields: [
    { key: 'reference', value: '12/2026/HĐDV', excerpt: '12/2026/HĐDV' },
    { key: 'signingDate', value: '2026-12-01', excerpt: '01/12/2026' },
    { key: 'partnerName', value: 'CÔNG TY TNHH ĐỐI TÁC SAO MAI', excerpt: 'CÔNG TY TNHH ĐỐI TÁC SAO MAI' },
    { key: 'signingPlace', value: 'TP. Hồ Chí Minh', excerpt: 'Thành phố Hồ Chí Minh' },
  ] });
  const result = await recognizeDraftFields(ownerActor, draft.id, draft.revision);
  expect(result).toMatchObject({ recognized: 4, placed: 3 });
  expect(result.draft.input).toMatchObject({ reference: '12/2026/HĐDV', signingDate: '2026-12-01', partnerName: 'CÔNG TY TNHH ĐỐI TÁC SAO MAI', signingPlace: 'TP. Hồ Chí Minh' });
  expect(fieldsOf(result.draft).map((field) => field.key).sort()).toEqual(['partnerName', 'reference', 'signingDate']);
  expect(result.draft.content).toContain('Số: 12/2026/HĐDV');
  expect(result.draft.content).toContain('tại Thành phố Hồ Chí Minh');
  expect(result.draft.revision).toBe(draft.revision + 1);
  expect(await draftingUsed(company.id)).toBe(before + 1);
});

test('the contract text sent to the AI has its sensitive data masked, and the values come back unmasked', async () => {
  const { ownerActor } = await business();
  const draft = await importDraft(ownerActor, { templateCode: 'service', ourParty: 'provider' }, upload('cccd.txt', `${TEXT}\nĐại diện: CCCD số 079195001234, điện thoại 0901234567.`));
  llm.generateJson.mockImplementation(async (prompt) => {
    expect(prompt).not.toContain('079195001234');
    const token = prompt.match(/\[[A-Z_]+_\d+\]/)?.[0] ?? '';
    return { fields: token ? [{ key: 'partnerIdentifier', value: token, excerpt: token }] : [] };
  });
  const result = await recognizeDraftFields(ownerActor, draft.id, draft.revision);
  expect(llm.generateJson).toHaveBeenCalled();
  expect(result.draft.input.partnerIdentifier).toMatch(/^(079195001234|0901234567)$/);
});

test('values the template does not accept and unknown fields are skipped', async () => {
  const { ownerActor } = await business();
  const draft = await imported(ownerActor);
  llm.generateJson.mockResolvedValue({ fields: [
    { key: 'signingDate', value: '2026-13-40', excerpt: '01/12/2026' },
    { key: 'secretField', value: 'x', excerpt: 'x' },
    { key: 'reference', value: '12/2026/HĐDV', excerpt: '12/2026/HĐDV' },
  ] });
  const result = await recognizeDraftFields(ownerActor, draft.id, draft.revision);
  expect(result.recognized).toBe(1);
  expect(result.draft.input.signingDate ?? '').toBe('');
  expect(result.draft.input.secretField).toBeUndefined();
});

test('when nothing is recognized no unit is used and the draft is unchanged', async () => {
  const { ownerActor, company } = await business();
  const draft = await imported(ownerActor);
  const before = await draftingUsed(company.id);
  llm.generateJson.mockResolvedValue({ fields: [] });
  const result = await recognizeDraftFields(ownerActor, draft.id, draft.revision);
  expect(result).toMatchObject({ recognized: 0, placed: 0 });
  expect(result.draft.revision).toBe(draft.revision);
  expect(await draftingUsed(company.id)).toBe(before);
});

test('a failed AI call uses no unit and unlocks the draft', async () => {
  const { ownerActor, company } = await business();
  const draft = await imported(ownerActor);
  const before = await draftingUsed(company.id);
  llm.generateJson.mockResolvedValue({ wrong: true });
  await expectError(recognizeDraftFields(ownerActor, draft.id, draft.revision), 'Kết quả nhận diện chưa đúng cấu trúc. Vui lòng thử lại.', 502);
  expect(await draftingUsed(company.id)).toBe(before);
  expect((await stored(draft)).generationToken).toBeUndefined();
});

test('a placed required field left empty blocks completion again', async () => {
  const { ownerActor } = await business();
  const draft = await imported(ownerActor);
  llm.generateJson.mockResolvedValue({ fields: [{ key: 'reference', value: '12/2026/HĐDV', excerpt: '12/2026/HĐDV' }] });
  const { draft: filled } = await recognizeDraftFields(ownerActor, draft.id, draft.revision);
  const { ContractDraftModel } = require('./helpers/drafts');
  const record = await ContractDraftModel.findById(draft.id);
  record.inputJson = JSON.stringify({ ...filled.input, reference: '' });
  await record.save();
  await expectError(decideDraft(ownerActor, draft.id, filled.revision, 'approve', ''), 'Vui lòng nhập số hợp đồng', 400);
});

test('in an uploaded text the AI also fills a field already placed but left empty, at its place', async () => {
  const { ownerActor } = await business();
  const draft = await imported(ownerActor);
  const { ContractDraftModel } = require('./helpers/drafts');
  const record = await ContractDraftModel.findById(draft.id);
  const document = JSON.parse(record.documentJson);
  document.content.push({ type: 'paragraph', content: [{ type: 'text', text: 'Số hợp đồng: ' }, { type: 'templateField', attrs: { key: 'reference', value: '' } }] });
  record.documentJson = JSON.stringify(document);
  await record.save();
  llm.generateJson.mockResolvedValue({ fields: [{ key: 'reference', value: '12/2026/HĐDV', excerpt: '12/2026/HĐDV' }] });
  const result = await recognizeDraftFields(ownerActor, draft.id, record.revision);
  expect(result).toMatchObject({ recognized: 1, placed: 1 });
  expect(result.draft.input.reference).toBe('12/2026/HĐDV');
  expect(fieldsOf(result.draft)).toEqual([
    { key: 'reference', value: '12/2026/HĐDV' },
    { key: 'reference', value: '12/2026/HĐDV' },
  ]);
});

test('a stale revision or a draft created from a template with every field already placed is rejected', async () => {
  const { ownerActor } = await business();
  const draft = await imported(ownerActor);
  await expectError(recognizeDraftFields(ownerActor, draft.id, draft.revision + 1), 'Bản nháp đã thay đổi. Vui lòng tải lại.', 409);
  const { createDraft } = require('./helpers/drafts');
  const studio = await createDraft(ownerActor, { studio: true });
  expect(studio.uploaded).toBe(false);
  await expectError(recognizeDraftFields(ownerActor, studio.id, studio.revision), 'Các mục thông tin trên mẫu đã có giá trị.', 400);
});

test('a value that runs on into the next item is cut before its label', async () => {
  const { ownerActor } = await business();
  const text = `${TEXT}\nĐịa chỉ bên B: số 45 đường Lê Văn Sỹ, TP. Hồ Chí Minh. Điện thoại: 0901 234 567.`;
  const draft = await importDraft(ownerActor, { templateCode: 'service', ourParty: 'provider' }, upload('dia-chi.txt', text));
  const address = 'số 45 đường Lê Văn Sỹ, TP. Hồ Chí Minh. Điện thoại: 0901 234 567';
  llm.generateJson.mockResolvedValue({ fields: [{ key: 'partnerAddress', value: address, excerpt: address }] });
  const result = await recognizeDraftFields(ownerActor, draft.id, draft.revision);
  expect(result.draft.input.partnerAddress).toBe('số 45 đường Lê Văn Sỹ, TP. Hồ Chí Minh');
  expect(fieldsOf(result.draft)).toEqual([{ key: 'partnerAddress', value: 'số 45 đường Lê Văn Sỹ, TP. Hồ Chí Minh' }]);
  expect(result.draft.content).toContain('TP. Hồ Chí Minh. Điện thoại: 0901 234 567.');
});

test('dates, amounts and choices written as in the text are stored the way the template keeps them', async () => {
  const { storedValue } = require('../dist/services/drafting/fieldRecognition.service');
  const date = { key: 'partnerBirthDate', kind: 'date' };
  for (const text of ['15/03/1995', '15-3-1995', '15.03.1995', 'ngày 15 tháng 3 năm 1995', '1995-03-15', '1995/3/15']) expect(storedValue(date, text)).toBe('1995-03-15');
  const money = { key: 'salary', kind: 'number' };
  for (const text of ['18.000.000', '18.000.000 đồng', '18000000 VND', '18 000 000đ']) expect(storedValue(money, text)).toBe('18000000');
  expect(storedValue(money, '30.000.000,50')).toBe('30000000.50');
  const term = { key: 'termType', kind: 'select', options: [{ value: 'fixed', label: 'Xác định thời hạn' }, { value: 'indefinite', label: 'Không xác định thời hạn' }] };
  expect(storedValue(term, 'xác định thời hạn')).toBe('fixed');
  expect(storedValue(term, 'indefinite')).toBe('indefinite');
  expect(storedValue({ key: 'job', kind: 'text' }, '  Kỹ sư  ')).toBe('Kỹ sư');
});

test('a date the AI copies as written in the text is still filled and placed', async () => {
  const { ownerActor } = await business();
  const draft = await imported(ownerActor);
  llm.generateJson.mockResolvedValue({ fields: [{ key: 'signingDate', value: '01/12/2026', excerpt: '01/12/2026' }] });
  const result = await recognizeDraftFields(ownerActor, draft.id, draft.revision);
  expect(result.draft.input.signingDate).toBe('2026-12-01');
  expect(fieldsOf(result.draft)).toEqual([{ key: 'signingDate', value: '2026-12-01' }]);
});

test('only the first run that fills something uses a unit; later runs are free up to five runs per draft', async () => {
  const { ownerActor, company } = await business();
  const draft = await imported(ownerActor);
  const before = await draftingUsed(company.id);
  expect(draft.recognition).toEqual({ charged: false, remaining: 5 });
  llm.generateJson.mockResolvedValueOnce({ fields: [] });
  let result = await recognizeDraftFields(ownerActor, draft.id, draft.revision);
  expect(result).toMatchObject({ recognized: 0, charged: false });
  expect(await draftingUsed(company.id)).toBe(before);
  llm.generateJson.mockResolvedValueOnce({ fields: [{ key: 'reference', value: '12/2026/HĐDV', excerpt: '12/2026/HĐDV' }] });
  result = await recognizeDraftFields(ownerActor, draft.id, result.draft.revision);
  expect(result).toMatchObject({ recognized: 1, charged: true });
  expect(await draftingUsed(company.id)).toBe(before + 1);
  llm.generateJson.mockResolvedValueOnce({ fields: [{ key: 'partnerName', value: 'CÔNG TY TNHH ĐỐI TÁC SAO MAI', excerpt: 'CÔNG TY TNHH ĐỐI TÁC SAO MAI' }] });
  result = await recognizeDraftFields(ownerActor, draft.id, result.draft.revision);
  expect(result).toMatchObject({ recognized: 1, charged: false });
  expect(result.draft.input.partnerName).toBe('CÔNG TY TNHH ĐỐI TÁC SAO MAI');
  expect(await draftingUsed(company.id)).toBe(before + 1);
  llm.generateJson.mockResolvedValue({ fields: [] });
  for (let run = 0; run < 2; run += 1) result = await recognizeDraftFields(ownerActor, draft.id, result.draft.revision);
  expect(result.draft.recognition).toEqual({ charged: true, remaining: 0 });
  await expectError(recognizeDraftFields(ownerActor, draft.id, result.draft.revision), 'Bản nháp này đã dùng hết 5 lần nhận diện bằng AI. Vui lòng tự điền các mục còn lại.', 400);
  expect(await draftingUsed(company.id)).toBe(before + 1);
});
