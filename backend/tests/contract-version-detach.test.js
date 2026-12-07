// Unit test cases for CON-12 detachVersion (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);

const detach = (w, contract, version) => h.call('post', `/contracts/${contract.id}/versions/${version.id}/detach`, w.owner);

test('UTCID01: the latest version is split into a new contract', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  const second = await h.addVersion(contract, { fileName: 'hop-dong-khac.pdf' });
  const response = await detach(w, contract, second);
  expect(response.status).toBe(201);
  const moved = await h.ContractVersionModel.findById(second._id).lean();
  expect(moved.versionNumber).toBe(1);
  expect(String(moved.contractId)).not.toBe(contract.id);
  expect(await h.ContractModel.findById(moved.contractId).lean()).toMatchObject({ title: 'hop-dong-khac', classification: { status: 'pending' } });
  expect(await h.ContractVersionModel.countDocuments({ contractId: contract._id })).toBe(1);
});

test('UTCID02: a contract with one version cannot be split', async () => {
  const w = await h.business();
  const { contract, version } = await h.addContract(w);
  await h.expectError(detach(w, contract, version), 'Hợp đồng chỉ có một phiên bản nên không cần tách.', 409);
});

test('UTCID03: only the latest version can be split', async () => {
  const w = await h.business();
  const { contract, version } = await h.addContract(w);
  await h.addVersion(contract);
  await h.expectError(detach(w, contract, version), 'Chỉ tách được phiên bản mới nhất.', 409);
});

test('UTCID04: a reviewed latest version cannot be split', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  const second = await h.addVersion(contract);
  await h.completedReview(w, contract, second);
  await h.expectError(detach(w, contract, second),
    'Phiên bản đã được rà soát, thanh toán hoặc hỏi đáp nên không thể chuyển sang hợp đồng khác.', 409);
});

test('UTCID05: a version id that does not belong to the contract is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.addVersion(contract);
  await h.expectError(detach(w, contract, { id: h.missingId() }), 'Không tìm thấy phiên bản.', 404);
});

test('UTCID06: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(await h.business('Công ty Khác'));
  const second = await h.addVersion(contract);
  await h.expectError(detach(w, contract, second), 'Không tìm thấy hợp đồng.', 404);
});
