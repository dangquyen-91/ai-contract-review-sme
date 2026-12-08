// Unit test cases for CON-11 attachAsVersion (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);

const attach = (w, target, source) => h.call('post', `/contracts/${target.id}/versions/attach`, w.owner, { sourceContractId: source.id });

test('UTCID01: an uploaded contract becomes the next version of another contract', async () => {
  const w = await h.business();
  const target = await h.addContract(w, { title: 'Hop-dong-lao-dong' });
  const source = await h.addContract(w, { title: 'Hop-dong-lao-dong (ban sua)' });
  const response = await attach(w, target.contract, source.contract);
  expect(response.status).toBe(200);
  expect(await h.ContractModel.exists({ _id: source.contract._id })).toBeNull();
  expect(await h.ContractVersionModel.findById(source.version._id).lean()).toMatchObject({ versionNumber: 2 });
  expect(String((await h.ContractVersionModel.findById(source.version._id).lean()).contractId)).toBe(target.contract.id);
});

test('UTCID02: a contract cannot be attached to itself', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.expectError(attach(w, contract, contract), 'Không thể gộp một hợp đồng vào chính nó.', 400);
});

test('UTCID03: an uploaded contract that was already reviewed cannot be moved', async () => {
  const w = await h.business();
  const target = await h.addContract(w);
  const source = await h.addContract(w);
  await h.completedReview(w, source.contract, source.version);
  await h.expectError(attach(w, target.contract, source.contract),
    'Phiên bản đã được rà soát, thanh toán hoặc hỏi đáp nên không thể chuyển sang hợp đồng khác.', 409);
});

test('UTCID04: a source contract with two versions cannot be attached', async () => {
  const w = await h.business();
  const target = await h.addContract(w);
  const source = await h.addContract(w);
  await h.addVersion(source.contract);
  await h.expectError(attach(w, target.contract, source.contract), 'Chỉ gộp được hợp đồng có đúng một phiên bản.', 409);
});

test('UTCID05: the same file as an existing version is rejected', async () => {
  const w = await h.business();
  const target = await h.addContract(w, { fileHash: 'same-file' });
  const source = await h.addContract(w, { fileHash: 'same-file' });
  await h.expectError(attach(w, target.contract, source.contract), 'Tệp này giống hệt phiên bản 1 của hợp đồng.', 409);
});

test('UTCID06: nothing can be attached while the target is being reviewed', async () => {
  const w = await h.business();
  const target = await h.addContract(w);
  const source = await h.addContract(w);
  await h.runningReview(w, target.contract, target.version);
  await h.expectError(attach(w, target.contract, source.contract), 'Hợp đồng đang được rà soát. Vui lòng chờ hoàn tất rồi thử lại.', 409);
});

test('UTCID07: an uploaded contract of another organization is not found', async () => {
  const w = await h.business();
  const target = await h.addContract(w);
  const source = await h.addContract(await h.business('Công ty Khác'));
  await h.expectError(attach(w, target.contract, source.contract), 'Không tìm thấy hợp đồng vừa tải lên.', 404);
});
