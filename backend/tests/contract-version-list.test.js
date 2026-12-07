// Unit test cases for CON-08 listContractVersions (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/contracts');

beforeAll(h.start);
afterAll(h.stop);

const versions = (w, contract) => h.call('get', `/contracts/${contract.id}/versions`, w.owner);

test('UTCID01: the versions are listed newest first with the current one marked', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w, { pages: 2 });
  await h.addVersion(contract, { fileName: 'ban-sua.pdf', pages: 3 });
  const response = await versions(w, contract);
  expect(response.status).toBe(200);
  expect(response.body.data.map((v) => [v.versionNumber, v.isCurrent, v.pageCount])).toEqual([[2, true, 3], [1, false, 2]]);
});

test('UTCID02: each version shows who uploaded it', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  const [first] = (await versions(w, contract)).body.data;
  expect(first.uploadedBy).toMatchObject({ id: w.owner.id, name: 'Trần Minh Tâm' });
});

test('UTCID03: a changed version reports how similar it is to the previous one', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.addVersion(contract, { text: `${h.LABOR_TEXT}\nĐiều 5. Thưởng cuối năm theo kết quả kinh doanh.` });
  const [latest] = (await versions(w, contract)).body.data;
  expect(latest.similarityToPrevious).toBeGreaterThan(0.5);
  expect(latest.similarityToPrevious).toBeLessThan(1);
});

test('UTCID04: a contract with one version lists only that version', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  expect((await versions(w, contract)).body.data).toHaveLength(1);
});

test('UTCID05: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(await h.business('Công ty Khác'));
  await h.expectError(versions(w, contract), 'Không tìm thấy hợp đồng.', 404);
});
