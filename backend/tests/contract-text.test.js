// Unit test cases for CON-04 getContractText (UTCID01–UTCID06 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);

const text = (w, contract, query = '') => h.call('get', `/contracts/${contract.id}/text${query}`, w.owner);

test('UTCID01: the extracted text is returned in full by default', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  const response = await text(w, contract);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ redacted: false, extractionStatus: 'completed', fileName: 'hop-dong.pdf' });
  expect(response.body.data.text).toContain('Nguyễn Văn An');
});

test('UTCID02: the redacted text replaces personal data with placeholders', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  const response = await text(w, contract, '?redacted=true');
  expect(response.body.data).toMatchObject({ redacted: true, redactionMode: 'token' });
  expect(response.body.data.text).not.toContain('012345678901');
  expect(response.body.data.text).toMatch(/\[ID_NUMBER_1\]/);
});

test('UTCID03: the partial display mode returns the masked spans to highlight', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  const response = await text(w, contract, '?redacted=true&redactionMode=partial');
  expect(response.body.data.redactionMode).toBe('partial');
  expect(response.body.data.redactionSpans.length).toBeGreaterThan(0);
});

test('UTCID04: an earlier version can be read by its id', async () => {
  const w = await h.business();
  const { contract, version } = await h.addContract(w, { text: 'Phiên bản đầu tiên của hợp đồng.' });
  await h.addVersion(contract, { text: 'Phiên bản thứ hai của hợp đồng.' });
  const response = await text(w, contract, `?versionId=${version.id}`);
  expect(response.body.data.text).toBe('Phiên bản đầu tiên của hợp đồng.');
});

test('UTCID05: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(await h.business('Công ty Khác'));
  await h.expectError(text(w, contract), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID06: an unknown redaction mode is rejected', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.expectError(text(w, contract, '?redacted=true&redactionMode=blur'), 'Giá trị không hợp lệ.', 400);
});
