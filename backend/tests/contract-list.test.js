// Unit test cases for CON-02 listContracts (UTCID01–UTCID09 in the test-case sheet).
const h = require('./helpers/contracts');

let w, other;
const list = (query = '', user = w.owner) => h.call('get', `/contracts${query}`, user);
const titles = (response) => response.body.data.map((item) => item.title);

beforeAll(async () => {
  await h.start();
  w = await h.business('Công ty Danh Sách');
  other = await h.business('Công ty Khác');
  await h.addContract(w, { title: 'Hop_dong_cung_cap_dich_vu', type: 'service', ourParty: 'client' });
  await h.addContract(w, { title: 'Hop-dong-lao-dong', status: 'reviewed' });
  await h.addContract(w, { title: 'hop-dong-mua-ban-hang-hoa', type: 'sales', ourParty: 'buyer', status: 'reviewed' });
  await h.addContract(other, { title: 'Hop dong cua cong ty khac' });
});
afterAll(h.stop);

test('UTCID01: the workspace contracts are listed with paging details', async () => {
  const response = await list();
  expect(response.status).toBe(200);
  expect(response.body.data).toHaveLength(3);
  expect(response.body.meta).toMatchObject({ page: 1, total: 3 });
});

test('UTCID02: contracts of another workspace are never listed', async () => {
  expect(titles(await list())).not.toContain('Hop dong cua cong ty khac');
});

test('UTCID03: search finds a contract by its title', async () => {
  expect(titles(await list('?search=Hop_dong_cung_cap_dich_vu'))).toEqual(['Hop_dong_cung_cap_dich_vu']);
});

test('UTCID04: the status filter keeps only matching contracts', async () => {
  expect(titles(await list('?status=uploaded'))).toEqual(['Hop_dong_cung_cap_dich_vu']);
  expect((await list('?status=reviewed')).body.data).toHaveLength(2);
});

test('UTCID05: the type filter keeps only that contract type', async () => {
  expect(titles(await list('?type=sales'))).toEqual(['hop-dong-mua-ban-hang-hoa']);
});

test('UTCID06: contracts can be sorted by title, ignoring letter case', async () => {
  expect(titles(await list('?sortBy=title&sortOrder=asc'))).toEqual(['Hop-dong-lao-dong', 'Hop_dong_cung_cap_dich_vu', 'hop-dong-mua-ban-hang-hoa']);
});

test('UTCID07: one contract per page gives three pages', async () => {
  const response = await list('?limit=1&page=2');
  expect(response.body.data).toHaveLength(1);
  expect(response.body.meta).toMatchObject({ page: 2, limit: 1, total: 3, totalPages: 3 });
});

test('UTCID08: an unknown status filter is rejected', async () => {
  await h.expectError(list('?status=done'), 'Giá trị không hợp lệ.', 400);
});

test('UTCID09: a signed-out request is rejected', async () => {
  await h.expectError(h.call('get', '/contracts'), 'Vui lòng đăng nhập để tiếp tục.', 401);
});
