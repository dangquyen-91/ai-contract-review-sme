// Unit test cases for CON-13 findVersionMatch (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);

const match = (w, contract) => h.call('get', `/contracts/${contract.id}/version-match`, w.owner);
const SERVICE_TEXT = [
  'HỢP ĐỒNG CUNG ỨNG DỊCH VỤ',
  'Điều 1. Bên B cung cấp dịch vụ vệ sinh văn phòng cho Bên A.',
  'Điều 2. Phí dịch vụ 20.000.000 đồng mỗi tháng.',
  'Điều 3. Thời hạn 6 tháng, nghiệm thu hằng tháng.',
].join('\n');

test('UTCID01: a slightly edited upload is matched to the existing contract it updates', async () => {
  const w = await h.business();
  const existing = await h.addContract(w, { title: 'Hop-dong-lao-dong' });
  const upload = await h.addContract(w, { title: 'Hop-dong-lao-dong (ban sua)', text: `${h.LABOR_TEXT}\nĐiều 5. Thưởng tháng 13.` });
  const response = await match(w, upload.contract);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ ready: true, eligible: true, match: { contractId: existing.contract.id, title: 'Hop-dong-lao-dong', nextVersionNumber: 2 } });
  expect(response.body.data.match.similarity).toBeGreaterThanOrEqual(0.35);
});

test('UTCID02: an unrelated contract is not suggested', async () => {
  const w = await h.business();
  await h.addContract(w, { title: 'Hop-dong-lao-dong' });
  const upload = await h.addContract(w, { title: 'Dich vu', type: 'service', ourParty: 'client', text: SERVICE_TEXT });
  expect((await match(w, upload.contract)).body.data).toMatchObject({ ready: true, eligible: true, match: null });
});

test('UTCID03: while the text is still being read the answer is not ready yet', async () => {
  const w = await h.business();
  const upload = await h.addContract(w, { version: { extractionStatus: 'processing' } });
  expect((await match(w, upload.contract)).body.data).toEqual({ ready: false, eligible: true, match: null });
});

test('UTCID04: a contract that was already reviewed is not offered as a new version', async () => {
  const w = await h.business();
  await h.addContract(w);
  const upload = await h.addContract(w);
  await h.completedReview(w, upload.contract, upload.version);
  expect((await match(w, upload.contract)).body.data).toEqual({ ready: true, eligible: false, match: null });
});

test('UTCID05: a contract with two versions is not offered as a new version', async () => {
  const w = await h.business();
  await h.addContract(w);
  const upload = await h.addContract(w);
  await h.addVersion(upload.contract);
  expect((await match(w, upload.contract)).body.data.eligible).toBe(false);
});

test('UTCID06: contracts of another organization are never suggested', async () => {
  const w = await h.business();
  await h.addContract(await h.business('Công ty Khác'), { title: 'Hop dong cong ty khac' });
  const upload = await h.addContract(w);
  expect((await match(w, upload.contract)).body.data.match).toBeNull();
});

test('UTCID07: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(await h.business('Công ty Khác'));
  await h.expectError(match(w, contract), 'Không tìm thấy hợp đồng.', 404);
});
