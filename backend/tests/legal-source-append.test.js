// Unit test cases for LEG-05 appendLegalSourcePart (UTCID01–UTCID11 in the test-case sheet).
const {
  start, stop, manager, created, appendLegalSourcePart, lawText, txt, expectError, missingId, chunksOf, eventsOf, worker, llm, OFFICIAL,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const MORE = [['Thực hiện hợp đồng', 'Các bên thực hiện hợp đồng theo đúng cam kết.'], ['Chấm dứt hợp đồng', 'Hợp đồng chấm dứt khi các bên hoàn thành nghĩa vụ.']];
const append = (actor, source, text, input) => appendLegalSourcePart(String(source._id), actor, txt(text), input);

test('UTCID01: a second part adds its articles after the stored ones and queues them', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  worker.queueLegalIngestion.mockClear();
  const result = await append(actor, source, lawText({ title: 'PHẦN HAI', from: 4, articles: MORE }));
  expect(result).toMatchObject({ chunkCount: 5, ingestion: { totalChunks: 5 }, coverage: { articleCount: 5, lastArticle: 5 } });
  expect(result.parts).toHaveLength(2);
  expect(result.parts[1]).toMatchObject({ articleFrom: 4, articleTo: 5, chunkCount: 2, skippedArticles: [] });
  expect((await chunksOf(source._id)).map((chunk) => [chunk.order, chunk.articleRef])).toEqual([
    [0, 'Điều 1'], [1, 'Điều 2'], [2, 'Điều 3'], [3, 'Điều 4'], [4, 'Điều 5'],
  ]);
  expect(worker.queueLegalIngestion).toHaveBeenCalledWith(String(source._id));
  expect((await eventsOf(source._id)).at(-1)).toMatchObject({ action: 'part_appended', details: { partIndex: 1, chunkCount: 2 } });
});

test('UTCID02: articles already stored are skipped and listed', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const overlapping = [['Giao kết hợp đồng', 'Nội dung trùng điều 3.'], ...MORE];
  const result = await append(actor, source, lawText({ title: 'PHẦN TRÙNG', from: 3, articles: overlapping }));
  expect(result.parts[1]).toMatchObject({ chunkCount: 2, skippedArticles: ['3'] });
});

test('UTCID03: a part whose articles are all stored is rejected', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await expectError(append(actor, source, lawText({ title: 'PHẦN LẶP LẠI' })), 'Mọi điều trong tệp này đã có trong văn bản pháp luật.', 409);
});

test('UTCID04: a file already stored is rejected', async () => {
  const { actor } = await manager();
  const first = await created(actor, { text: lawText({ title: 'TỆP ĐÃ LƯU' }) });
  const second = await created(actor);
  await expectError(append(actor, second, lawText({ title: 'TỆP ĐÃ LƯU' })), `Tệp này đã được tải lên cho văn bản "${first.title}".`, 409);
});

test('UTCID05: a part numbered as another document is rejected', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await expectError(append(actor, source, lawText({ number: '10/2020/QH14', title: 'PHẦN KHÁC SỐ', from: 4, articles: MORE })),
    'The file is numbered 10/2020/QH14, but the legal source is 99/2026/QH15', 400);
});

test('UTCID06: an unknown source is not found', async () => {
  const { actor } = await manager();
  await expectError(appendLegalSourcePart(missingId(), actor, txt(lawText({ title: 'KHÔNG CÓ NGUỒN' }))), 'Không tìm thấy văn bản pháp luật.', 404);
});

test('UTCID07: without the AI service no part is added', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  llm.isLlmConfigured = false;
  try {
    await expectError(append(actor, source, lawText({ title: 'PHẦN KHÔNG AI', from: 4, articles: MORE })), 'Dịch vụ AI chưa được cấu hình.', 400);
  } finally {
    llm.isLlmConfigured = true;
  }
  expect(await chunksOf(source._id)).toHaveLength(3);
});

test('UTCID08: a source without a number takes the number found in the new part', async () => {
  const { actor } = await manager();
  const source = await created(actor, { input: { documentNumber: undefined }, text: lawText({ number: null, title: 'LUẬT CHƯA CÓ SỐ' }) });
  expect(source.documentNumber).toBeUndefined();
  const result = await append(actor, source, lawText({ title: 'PHẦN CÓ SỐ', from: 4, articles: MORE }));
  expect(result.documentNumber).toBe('99/2026/QH15');
});

test('UTCID09: a reference file that differs from the new part must be acknowledged', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const changed = [[MORE[0][0], 'Các bên thực hiện theo nội dung khác hẳn.'], MORE[1]];
  const reference = () => txt(lawText({ title: 'THAM CHIẾU PHẦN HAI', from: 4, articles: changed }));
  const part = () => txt(lawText({ title: 'PHẦN HAI CÓ THAM CHIẾU', from: 4, articles: MORE }));
  await expectError(appendLegalSourcePart(String(source._id), actor, part(), { referenceOrigin: OFFICIAL }, reference()),
    'Có 1 điều khác với tệp tham chiếu. Vui lòng kiểm tra và xác nhận nếu vẫn giữ nội dung này.', 409);
  const result = await appendLegalSourcePart(String(source._id), actor, part(), { referenceOrigin: OFFICIAL, acknowledgeDifferences: true }, reference());
  expect(result.parts[1].crossCheck).toMatchObject({ result: 'different', differing: 1, acknowledged: true });
});

test('UTCID10: an expected article count given with the part is used for the coverage', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const result = await append(actor, source, lawText({ title: 'PHẦN HAI ĐẾM ĐIỀU', from: 4, articles: MORE }), { expectedArticleCount: 6 });
  expect(result.coverage).toMatchObject({ articleCount: 5, expectedArticleCount: 6, complete: false });
});

test('UTCID11: a part of a catalog law that lost the wording the playbook relies on is rejected', async () => {
  const { actor } = await manager();
  const source = await created(actor, { input: { code: 'labor_code_2019', documentNumber: '45/2019/QH14' }, text: lawText({ number: '45/2019/QH14', title: 'BỘ LUẬT LAO ĐỘNG PHẦN 1' }) });
  await expectError(append(actor, source, lawText({ number: '45/2019/QH14', title: 'BỘ LUẬT LAO ĐỘNG PHẦN 2', from: 20, articles: [['Loại hợp đồng lao động', 'Thời hạn tối đa 60 tháng.']] })),
    'Có 1 điều không chứa nội dung mà bộ tiêu chí rà soát cần dùng: Điều 20 ("không quá 36 tháng")', 400);
});
