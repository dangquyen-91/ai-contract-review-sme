// Unit test cases for CON-14 retryClassification (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);
beforeEach(() => jest.clearAllMocks());

const retry = (w, contract, user = w.owner) => h.call('post', `/contracts/${contract.id}/classify`, user);
const failed = (space, fields = {}) => h.addContract(space, {
  type: undefined, ourParty: undefined, classification: { status: 'failed', error: 'AI quá tải' }, ...fields,
});

test('UTCID01: a failed classification is queued again', async () => {
  const w = await h.business();
  const { contract } = await failed(w);
  expect((await retry(w, contract)).status).toBeLessThan(300);
  expect((await h.ContractModel.findById(contract._id).lean()).classification.status).toBe('pending');
  expect(h.queue.addJobWithTimeout).toHaveBeenCalledWith(expect.anything(), 'classify', { contractId: contract.id }, expect.anything());
});

test('UTCID02: a contract whose type is confirmed is not classified again', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.expectError(retry(w, contract), 'Loại hợp đồng đã được xác nhận.', 409);
});

test('UTCID03: a contract whose text is not ready cannot be classified', async () => {
  const w = await h.business();
  const { contract } = await failed(w, { version: { extractionStatus: 'processing' } });
  await h.expectError(retry(w, contract), 'Nội dung hợp đồng chưa sẵn sàng.', 409);
});

test('UTCID04: a classification that is running is not queued twice', async () => {
  const w = await h.business();
  const { contract } = await failed(w, { classification: { status: 'running', startedAt: new Date() } });
  await h.expectError(retry(w, contract), 'Hợp đồng đang hoặc đã được phân loại.', 409);
  expect(h.queue.addJobWithTimeout).not.toHaveBeenCalled();
});

test('UTCID05: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await failed(await h.business('Công ty Khác'));
  await h.expectError(retry(w, contract), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID06: a Manager cannot classify contracts', async () => {
  const w = await h.business();
  const { contract } = await failed(w);
  await h.expectError(retry(w, contract, await h.account('manager')), 'Bạn không có quyền thực hiện thao tác này.', 403);
});
