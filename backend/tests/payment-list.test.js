// Unit test cases for PAY-02 listPayments (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/payments');

beforeAll(h.start);
afterAll(h.stop);

const codesOf = (response) => response.body.data.items.map((order) => order.orderCode);

test('UTCID01: the Owner sees the orders of the organization, newest first', async () => {
  const w = await h.workspace();
  const first = (await h.checkout(w)).body.data.orderCode;
  const second = (await h.checkout(w, { planCode: 'business_pro', action: 'purchase' })).body.data.orderCode;
  const response = await h.list(w);
  expect(response.status).toBe(200);
  expect(codesOf(response)).toEqual([second, first]);
});

test('UTCID02: a personal account sees its own orders', async () => {
  const w = await h.workspace(true);
  const code = (await h.checkout(w, { planCode: 'personal_pro', action: 'purchase' })).body.data.orderCode;
  expect(codesOf(await h.list(w))).toEqual([code]);
});

test('UTCID03: a workspace without orders gets an empty list', async () => {
  const w = await h.workspace();
  const response = await h.list(w);
  expect(response.status).toBe(200);
  expect(response.body.data).toEqual({ items: [], page: 1, pageSize: 20 });
});

test('UTCID04: orders of another organization are not included', async () => {
  const w = await h.workspace();
  const other = await h.workspace();
  await h.checkout(other);
  expect(codesOf(await h.list(w))).toEqual([]);
});

test('UTCID05: Staff cannot list the orders', async () => {
  const w = await h.workspace();
  await h.expectError(h.list(w, await h.user(w.org, 'staff')),
    'Chỉ chủ tổ chức hoặc chủ tài khoản cá nhân được quản lý gói dịch vụ.', 403);
});

test('UTCID06: the Owner of another organization cannot list them', async () => {
  const w = await h.workspace();
  await h.expectError(h.list(w, (await h.workspace()).owner),
    'Bạn không thuộc tổ chức này hoặc tài khoản đã bị vô hiệu hóa.', 403);
});

test('UTCID07: a signed-out request is rejected', async () => {
  const w = await h.workspace();
  await h.expectError(h.api().get(h.base(w)), 'Vui lòng đăng nhập để tiếp tục.', 401);
});
