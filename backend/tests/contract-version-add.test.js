// Unit test cases for CON-07 addContractVersion (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);
beforeEach(() => jest.clearAllMocks());

const addFile = (w, contract, options = {}) => h.upload(w, { path: `/contracts/${contract.id}/versions`, ...options });

test('UTCID01: a new file becomes version 2 and its text extraction starts', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  const response = await addFile(w, contract, { name: 'ban-sua.pdf', buffer: Buffer.from('%PDF-1.4 v2') });
  expect([201, 202]).toContain(response.status);
  expect(await h.ContractVersionModel.findOne({ contractId: contract._id, versionNumber: 2 }).lean()).toMatchObject({ fileName: 'ban-sua.pdf', extractionStatus: 'processing' });
  expect(h.extraction.enqueueExtraction).toHaveBeenCalledTimes(1);
});

test('UTCID02: a note can be kept with the new version', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await addFile(w, contract, { buffer: Buffer.from('%PDF-1.4 note'), fields: { note: 'Sửa điều 3 về lương' } });
  expect((await h.ContractVersionModel.findOne({ contractId: contract._id, versionNumber: 2 }).lean()).note).toBe('Sửa điều 3 về lương');
});

test('UTCID03: the same file as version 1 is rejected', async () => {
  const w = await h.business();
  const first = await h.upload(w, { name: 'goc.pdf', buffer: Buffer.from('%PDF-1.4 same') });
  await h.expectError(addFile(w, { id: first.body.data._id }, { name: 'goc.pdf', buffer: Buffer.from('%PDF-1.4 same') }),
    'Tệp này giống hệt phiên bản 1 của hợp đồng.', 409);
});

test('UTCID04: a new version cannot be added while the contract is being reviewed', async () => {
  const w = await h.business();
  const { contract, version } = await h.addContract(w);
  await h.runningReview(w, contract, version);
  await h.expectError(addFile(w, contract, { buffer: Buffer.from('%PDF-1.4 during review') }),
    'Hợp đồng đang được rà soát. Vui lòng chờ hoàn tất trước khi tải phiên bản mới.', 409);
});

test('UTCID05: a request without a file is rejected', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.expectError(h.call('post', `/contracts/${contract.id}/versions`, w.owner), 'Vui lòng chọn tệp hợp đồng cho phiên bản mới.', 400);
});

test('UTCID06: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(await h.business('Công ty Khác'));
  await h.expectError(addFile(w, contract, { buffer: Buffer.from('%PDF-1.4 other') }), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID07: an Expert cannot add versions', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.expectError(addFile(w, contract, { user: await h.account('expert') }), 'Bạn không có quyền thực hiện thao tác này.', 403);
});
