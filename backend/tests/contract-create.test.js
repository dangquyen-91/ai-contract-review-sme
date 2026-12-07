// Unit test cases for CON-01 createContract (UTCID01–UTCID12 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);
beforeEach(() => jest.clearAllMocks());

test('UTCID01: the Owner uploads a PDF; the file is stored and text extraction starts', async () => {
  const w = await h.business();
  const response = await h.upload(w);
  expect(response.status).toBe(202);
  expect(response.body.data).toMatchObject({ title: 'hop-dong-dich-vu', ownerType: 'organization', status: 'uploaded', classification: { status: 'pending' } });
  expect(h.storage.uploadContractFile).toHaveBeenCalledTimes(1);
  expect(h.extraction.enqueueExtraction).toHaveBeenCalledTimes(1);
  expect(await h.ContractVersionModel.findOne({ contractId: response.body.data._id }).lean()).toMatchObject({ versionNumber: 1, extractionStatus: 'processing' });
});

test('UTCID02: a JPEG photo of a contract is accepted', async () => {
  const w = await h.business();
  const response = await h.upload(w, { name: 'anh-hop-dong.jpg', type: 'image/jpeg', buffer: h.JPEG });
  expect(response.status).toBe(202);
  expect(response.body.data.title).toBe('anh-hop-dong');
});

test('UTCID03: a personal account uploads into its own workspace', async () => {
  const p = await h.personal();
  const response = await h.upload(p, { buffer: Buffer.from('%PDF-1.4 personal') });
  expect(response.status).toBe(202);
  expect(response.body.data).toMatchObject({ ownerType: 'personal', orgId: p.id });
});

test('UTCID04: a contract type and party chosen at upload are confirmed by the user', async () => {
  const w = await h.business();
  const response = await h.upload(w, { buffer: Buffer.from('%PDF-1.4 typed'), fields: { type: 'labor', ourParty: 'employer' } });
  expect(response.status).toBe(202);
  expect(response.body.data).toMatchObject({ type: 'labor', ourParty: 'employer', classification: { status: 'completed', source: 'user' } });
});

test('UTCID05: the same file uploaded again is reported as a duplicate', async () => {
  const w = await h.business();
  await h.upload(w);
  await h.expectError(h.upload(w), 'Tệp này giống hệt hợp đồng "hop-dong-dich-vu" (phiên bản 1) đã tải lên trước đó.', 409);
});

test('UTCID06: a text file is rejected', async () => {
  const w = await h.business();
  await h.expectError(h.upload(w, { name: 'hop-dong.txt', type: 'text/plain', buffer: Buffer.from('hello') }),
    'Định dạng tệp không được hỗ trợ: text/plain', 400);
});

test('UTCID07: a file named .pdf whose content is not a PDF is rejected', async () => {
  const w = await h.business();
  await h.expectError(h.upload(w, { name: 'gia.pdf', buffer: Buffer.from('not a pdf') }), 'Nội dung tệp không khớp định dạng hoặc tệp đã hỏng.', 400);
  expect(h.storage.uploadContractFile).not.toHaveBeenCalled();
});

test('UTCID08: a party without a contract type is rejected', async () => {
  const w = await h.business();
  await h.expectError(h.upload(w, { buffer: Buffer.from('%PDF-1.4 party'), fields: { ourParty: 'employer' } }),
    'Vui lòng chọn loại hợp đồng trước khi chọn bên của bạn.', 400);
});

test('UTCID09: a personal account cannot choose a business-only contract type', async () => {
  const p = await h.personal();
  await h.expectError(h.upload(p, { buffer: Buffer.from('%PDF-1.4 sales'), fields: { type: 'sales', ourParty: 'buyer' } }),
    'Tài khoản cá nhân chỉ rà soát được hợp đồng bảo hiểm, mua bán nhà ở và lao động.', 400);
});

test('UTCID10: an Expert cannot upload contracts', async () => {
  const w = await h.business();
  await h.expectError(h.upload(w, { user: await h.account('expert') }), 'Bạn không có quyền thực hiện thao tác này.', 403);
});

test('UTCID11: a signed-out upload is rejected', async () => {
  await h.expectError(h.call('post', '/contracts').attach('file', h.PDF, { filename: 'a.pdf', contentType: 'application/pdf' }),
    'Vui lòng đăng nhập để tiếp tục.', 401);
});

test('UTCID12: a file larger than 20 MB is rejected', async () => {
  const w = await h.business();
  const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(20 * 1024 * 1024 + 1)]);
  await h.expectError(h.upload(w, { name: 'lon.pdf', buffer: big }), 'Tệp vượt quá giới hạn 20 MB.', 413);
});
