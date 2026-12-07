// Unit test cases for CON-03 getContractById (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);

test('UTCID01: the Owner opens a contract with its type, party and current version', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w, { title: 'Hop_dong_cung_cap_dich_vu', type: 'service', ourParty: 'client' });
  const response = await h.call('get', `/contracts/${contract.id}`, w.owner);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ title: 'Hop_dong_cung_cap_dich_vu', type: 'service', ourParty: 'client' });
  expect(response.body.data.currentVersion).toMatchObject({ versionNumber: 1 });
});

test('UTCID02: Staff of the same organization can open it', async () => {
  const w = await h.business();
  const staff = await h.account('staff', w.company._id);
  const { contract } = await h.addContract(w);
  expect((await h.call('get', `/contracts/${contract.id}`, staff)).status).toBe(200);
});

test('UTCID03: the current version is the newest one', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.addVersion(contract, { fileName: 'hop-dong-v2.pdf' });
  const response = await h.call('get', `/contracts/${contract.id}`, w.owner);
  expect(response.body.data.currentVersion).toMatchObject({ versionNumber: 2 });
});

test('UTCID04: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(await h.business('Công ty Khác'));
  await h.expectError(h.call('get', `/contracts/${contract.id}`, w.owner), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID05: a malformed contract id is rejected', async () => {
  const w = await h.business();
  await h.expectError(h.call('get', '/contracts/abc', w.owner), 'Mã hợp đồng không hợp lệ.', 400);
});

test('UTCID06: a signed-out request is rejected', async () => {
  await h.expectError(h.call('get', `/contracts/${h.missingId()}`), 'Vui lòng đăng nhập để tiếp tục.', 401);
});
