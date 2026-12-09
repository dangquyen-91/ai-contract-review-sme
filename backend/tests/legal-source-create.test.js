// Unit test cases for LEG-02 createLegalSource (UTCID01–UTCID11 in the test-case sheet).
const {
  start, stop, manager, created, createLegalSource, sourceInput, lawText, txt, ARTICLES, OFFICIAL, expectError, chunksOf, eventsOf,
  storage, worker, llm, LegalSourceModel, LegalKnowledgeChunkModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const create = (actor, input = {}, file = txt(lawText({ title: `LUẬT TẠO MỚI ${Math.random()}` })), referenceFile) =>
  createLegalSource({ input: sourceInput(input), file, referenceFile, actor });

test('UTCID01: a legal source is stored with its articles, its file and a queued ingestion', async () => {
  const { actor, user } = await manager();
  const source = await created(actor);
  expect(source).toMatchObject({
    title: 'Luật Thử nghiệm', documentNumber: '99/2026/QH15', status: 'in_force', chunkCount: 3, inCatalog: false,
    ingestion: { status: 'queued', totalChunks: 3, embeddedChunks: 0 }, createdBy: { id: user.id, name: 'Quản lý Pháp lý' },
    parts: [{ articleFrom: 1, articleTo: 3, chunkCount: 3, hasFile: true, mimeType: 'text/plain' }],
  });
  expect((await chunksOf(source._id)).map((chunk) => [chunk.order, chunk.articleRef])).toEqual([[0, 'Điều 1'], [1, 'Điều 2'], [2, 'Điều 3']]);
  expect(worker.queueLegalIngestion).toHaveBeenCalledWith(String(source._id));
  expect((await eventsOf(source._id)).map((event) => [event.action, event.details.chunkCount])).toEqual([['created', 3]]);
});

test('UTCID02: a text without a stated origin is rejected', async () => {
  const { actor } = await manager();
  await expectError(create(actor, { origin: undefined }), 'Say where the text was taken from: origin.publisher and origin.url are required', 400);
});

test('UTCID03: a code that already exists is rejected', async () => {
  const { actor } = await manager();
  const first = await created(actor);
  await expectError(create(actor, { code: first.code }), `Văn bản pháp luật có mã "${first.code}" đã tồn tại.`, 409);
});

test('UTCID04: a file numbered differently from the entered number is rejected', async () => {
  const { actor } = await manager();
  await expectError(create(actor, { documentNumber: '45/2019/QH14' }), 'The file is numbered 99/2026/QH15, but the legal source is 45/2019/QH14', 400);
});

test('UTCID05: a file already stored for another legal source is rejected', async () => {
  const { actor } = await manager();
  const file = txt(lawText({ title: 'LUẬT DÙNG CHUNG TỆP' }));
  const first = await create(actor, {}, file);
  await expectError(create(actor, {}, txt(lawText({ title: 'LUẬT DÙNG CHUNG TỆP' }))), `Tệp này đã được tải lên cho văn bản "${first.title}".`, 409);
});

test('UTCID06: a text from an unofficial site needs a reference file from another source', async () => {
  const { actor } = await manager();
  await expectError(create(actor, { origin: { publisher: 'other', url: 'https://thuvienphapluat.vn/luat' } }),
    'Văn bản lấy từ trang không chính thức. Vui lòng gửi kèm tệp tham chiếu cùng nội dung lấy từ nguồn khác và ghi rõ nguồn của tệp tham chiếu.', 400);
});

test('UTCID07: a reference file that differs must be acknowledged, then the difference is kept as a warning', async () => {
  const { actor } = await manager();
  const changed = ARTICLES.map(([title, body], i) => (i === 0 ? [title, 'Luật này quy định nội dung khác hẳn bản chính.'] : [title, body]));
  const main = () => txt(lawText({ title: 'LUẬT CÓ THAM CHIẾU' }));
  const reference = () => txt(lawText({ title: 'BẢN THAM CHIẾU', articles: changed }));
  const unofficial = { origin: { publisher: 'other', url: 'https://thuvienphapluat.vn/luat' }, referenceOrigin: OFFICIAL };
  await expectError(create(actor, unofficial, main(), reference()), 'Có 1 điều khác với tệp tham chiếu. Vui lòng kiểm tra và xác nhận nếu vẫn giữ nội dung này.', 409);
  const source = await create(actor, { ...unofficial, acknowledgeDifferences: true }, main(), reference());
  expect(source.parts[0].crossCheck).toMatchObject({ result: 'different', differing: 1, acknowledged: true, hasReferenceFile: true });
  expect(source.coverage.warnings).toEqual(['Có 1 điều khác với tệp tham chiếu và đã được giữ lại có chủ đích: Điều 1']);
});

test('UTCID08: a catalog law whose article lost the wording the playbook relies on is rejected', async () => {
  const { actor } = await manager();
  const file = txt(lawText({ number: '45/2019/QH14', from: 20, articles: [['Loại hợp đồng lao động', 'Hợp đồng xác định thời hạn có thời hạn tối đa 60 tháng.']] }));
  await expectError(create(actor, { code: 'labor_code_2019', documentNumber: '45/2019/QH14' }, file),
    'Có 1 điều không chứa nội dung mà bộ tiêu chí rà soát cần dùng: Điều 20 ("không quá 36 tháng")', 400);
});

test('UTCID09: without the AI service nothing is stored', async () => {
  const { actor } = await manager();
  llm.isLlmConfigured = false;
  try {
    await expectError(create(actor, { code: 'no_ai_law' }), 'Dịch vụ AI chưa được cấu hình.', 400);
  } finally {
    llm.isLlmConfigured = true;
  }
  expect(await LegalSourceModel.exists({ code: 'no_ai_law' })).toBeNull();
});

test('UTCID10: when the ingestion cannot be queued the source, its articles and its file are removed', async () => {
  const { actor } = await manager();
  worker.queueLegalIngestion.mockRejectedValueOnce(new Error('Redis is unavailable'));
  storage.deleteContractFile.mockClear();
  await expect(create(actor, { code: 'queue_down_law' })).rejects.toThrow('Redis is unavailable');
  expect(await LegalSourceModel.exists({ code: 'queue_down_law' })).toBeNull();
  expect(await LegalKnowledgeChunkModel.countDocuments({ articleRef: 'Điều 1', chunkText: /LUẬT TẠO MỚI/ })).toBe(0);
  expect(storage.deleteContractFile).toHaveBeenCalledTimes(1);
});

test('UTCID11: the contract types a source applies to are stored; an unknown type is rejected and nothing is stored', async () => {
  const { actor } = await manager();
  const source = await created(actor, { input: { contractTypes: ['labor', 'life_insurance'] } });
  expect((await LegalSourceModel.findById(source._id).lean()).contractTypes).toEqual(['labor', 'life_insurance']);
  const before = await LegalSourceModel.countDocuments();
  await expectError(create(actor, { code: `unknown_type_${Date.now()}`, contractTypes: ['labor', 'zz_unknown'] }), 'Loại hợp đồng không hợp lệ: zz_unknown.', 400);
  expect(await LegalSourceModel.countDocuments()).toBe(before);
});
