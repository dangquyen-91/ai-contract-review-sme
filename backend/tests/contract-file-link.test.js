// Unit test cases for CON-05 getContractFileLink (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);

const fileLink = (w, contract, query = '') => h.call('get', `/contracts/${contract.id}/file${query}`, w.owner);

test('UTCID01: a private download link to the original file is returned, valid for 5 minutes', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  const response = await fileLink(w, contract);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ fileName: 'hop-dong.pdf', mimeType: 'application/pdf' });
  expect(response.body.data.url).toMatch(/^https:\/\/files\.test\//);
  const minutes = (new Date(response.body.data.expiresAt) - Date.now()) / 60000;
  expect(minutes).toBeGreaterThan(4);
  expect(minutes).toBeLessThanOrEqual(5);
});

test('UTCID02: the link of an earlier version points to that version\'s file', async () => {
  const w = await h.business();
  const { contract, version } = await h.addContract(w, { fileName: 'ban-dau.pdf' });
  await h.addVersion(contract, { fileName: 'ban-sua.pdf' });
  expect((await fileLink(w, contract, `?versionId=${version.id}`)).body.data.fileName).toBe('ban-dau.pdf');
});

test('UTCID03: a version without a stored file has no link', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w, { version: { fileKey: null, fileResourceType: null } });
  await h.expectError(fileLink(w, contract), 'Hợp đồng này không có tệp gốc.', 404);
});

test('UTCID04: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(await h.business('Công ty Khác'));
  await h.expectError(fileLink(w, contract), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID05: a signed-out request is rejected', async () => {
  await h.expectError(h.call('get', `/contracts/${h.missingId()}/file`), 'Vui lòng đăng nhập để tiếp tục.', 401);
});
