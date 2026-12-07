// Unit test cases for PAY-03 getPayment (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/payments');

const NOT_FOUND = 'Không tìm thấy đơn thanh toán.';

beforeAll(h.start);
afterAll(h.stop);

test('UTCID01: the Owner reads an order of the organization', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  const response = await h.read(w, code);
  expect(response.status).toBe(200);
  expect(response.body.data).toMatchObject({ orderCode: code, amount: 499000, status: 'pending' });
});

test('UTCID02: reading a paid order does not activate it', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  h.paid(code);
  expect((await h.read(w, code)).body.data.status).toBe('pending');
  expect(await h.periodsPaidBy(code)).toBe(0);
});

test('UTCID03: an order of another organization is not found', async () => {
  const w = await h.workspace();
  const other = await h.workspace();
  const code = (await h.checkout(other)).body.data.orderCode;
  await h.expectError(h.read(w, code), NOT_FOUND, 404);
});

test('UTCID04: an order code that does not exist is not found', async () => {
  const w = await h.workspace();
  await h.expectError(h.read(w, 999999999), NOT_FOUND, 404);
});

test('UTCID05: an order code that is not a number is rejected', async () => {
  const w = await h.workspace();
  await h.expectError(h.read(w, 'abc'), 'Kiểu dữ liệu không hợp lệ.', 400);
});

test('UTCID06: Staff cannot read the order', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  await h.expectError(h.read(w, code, await h.user(w.org, 'staff')),
    'Chỉ chủ tổ chức hoặc chủ tài khoản cá nhân được quản lý gói dịch vụ.', 403);
});

test('UTCID07: a signed-out request is rejected', async () => {
  const w = await h.workspace();
  await h.expectError(h.api().get(`${h.base(w)}/123456`), 'Vui lòng đăng nhập để tiếp tục.', 401);
});
