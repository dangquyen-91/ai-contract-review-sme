// Unit test cases for PAY-01 createPayment (UTCID01–UTCID15 in the test-case sheet).
const h = require('./helpers/payments');

const NOT_FOR_ACCOUNT = 'Số tiền thanh toán hoặc gói dịch vụ không phù hợp với tài khoản này.';
const PAYER_ONLY = 'Chỉ chủ tổ chức hoặc chủ tài khoản cá nhân được quản lý gói dịch vụ.';

beforeAll(h.start);
afterAll(h.stop);

test('UTCID01: the Owner checks out Business Starter at the server price, with no rights before payment', async () => {
  const w = await h.workspace();
  const response = await h.checkout(w);
  expect(response.status).toBe(201);
  expect(response.body.data).toMatchObject({ planCode: 'business_starter', amount: 499000, status: 'pending', fulfilledAt: null });
  expect(response.body.data.checkoutUrl).toMatch(/^https:\/\/pay\.payos\.vn\//);
  expect(await h.SubscriptionPeriodModel.countDocuments({ orgId: w.org.id, paymentReference: { $exists: true } })).toBe(0);
});

test('UTCID02: a personal account checks out Personal Pro for 99.000 đ', async () => {
  const w = await h.workspace(true);
  const response = await h.checkout(w, { planCode: 'personal_pro', action: 'purchase' });
  expect(response.status).toBe(201);
  expect(response.body.data).toMatchObject({ planCode: 'personal_pro', amount: 99000 });
});

test('UTCID03: the same request sent twice creates one order', async () => {
  const w = await h.workspace();
  const key = h.randomUUID();
  const [first, second] = await Promise.all([h.checkout(w, undefined, key), h.checkout(w, undefined, key)]);
  expect(second.body.data.orderCode).toBe(first.body.data.orderCode);
  expect(await h.PaymentModel.countDocuments({ orgId: w.org.id })).toBe(1);
});

test('UTCID04: a request key reused for another plan is rejected', async () => {
  const w = await h.workspace();
  const key = h.randomUUID();
  await h.checkout(w, undefined, key);
  await h.expectError(h.checkout(w, { planCode: 'business_pro', action: 'purchase' }, key),
    'Mã yêu cầu thanh toán đã được dùng cho giao dịch khác. Vui lòng tải lại trang.', 409);
});

test('UTCID05: a new checkout replaces an abandoned unpaid order', async () => {
  const w = await h.workspace();
  const first = (await h.checkout(w)).body.data.orderCode;
  const next = await h.checkout(w, { planCode: 'business_pro', action: 'purchase' });
  expect(next.status).toBe(201);
  expect(await h.PaymentModel.findOne({ orderCode: first }).lean()).toMatchObject({ status: 'cancelled', isOpen: false });
});

test('UTCID06: a price sent by the browser is rejected', async () => {
  const w = await h.workspace();
  await h.expectError(h.checkout(w, { planCode: 'business_starter', action: 'purchase', amount: 1 }),
    'Trường không được hỗ trợ: amount.', 400);
});

test('UTCID07: the free plan cannot be bought', async () => {
  const w = await h.workspace(true);
  await h.expectError(h.checkout(w, { planCode: 'personal_free', action: 'purchase' }), NOT_FOR_ACCOUNT, 400);
});

test('UTCID08: a personal account cannot buy a business plan', async () => {
  const w = await h.workspace(true);
  await h.expectError(h.checkout(w), NOT_FOR_ACCOUNT, 400);
});

test('UTCID09: an unknown plan code is not found', async () => {
  const w = await h.workspace();
  const response = await h.checkout(w, { planCode: 'gold', action: 'purchase' });
  expect(response.status).toBe(404);
  expect(response.body.error.message).toBe('Không tìm thấy gói dịch vụ.');
  expect(await h.PaymentModel.countDocuments({ orgId: w.org.id })).toBe(0);
});

test('UTCID10: a checkout without a request key is rejected', async () => {
  const w = await h.workspace();
  await h.expectError(
    h.api().post(h.base(w)).set('Authorization', h.auth(w.owner)).send({ planCode: 'business_starter', action: 'purchase' }),
    'Thiếu mã yêu cầu hợp lệ. Vui lòng tải lại trang và thử lại.', 400);
});

test('UTCID11: Staff cannot pay for the organization', async () => {
  const w = await h.workspace();
  const staff = await h.user(w.org, 'staff');
  await h.expectError(h.checkout(w, undefined, h.randomUUID(), staff), PAYER_ONLY, 403);
});

test('UTCID12: the Owner of another organization cannot pay for it', async () => {
  const w = await h.workspace();
  const other = await h.workspace();
  await h.expectError(h.checkout(w, undefined, h.randomUUID(), other.owner),
    'Bạn không thuộc tổ chức này hoặc tài khoản đã bị vô hiệu hóa.', 403);
});

test('UTCID13: a signed-out request is rejected', async () => {
  const w = await h.workspace();
  await h.expectError(h.api().post(h.base(w)).send({}), 'Vui lòng đăng nhập để tiếp tục.', 401);
});

test('UTCID14: an order with a partial payment blocks a new checkout', async () => {
  const w = await h.workspace();
  const code = (await h.checkout(w)).body.data.orderCode;
  Object.assign(h.remoteOrders.get(code), { amountPaid: 1000, status: 'CANCELLED' });
  await h.sync(w, code);
  await h.expectError(h.checkout(w),
    'Đang có đơn thanh toán chưa hoàn tất. Hãy kiểm tra hoặc hủy đơn đó trước khi tạo đơn mới.', 409);
});

test('UTCID15: a review of a single contract can no longer be bought', async () => {
  const w = await h.workspace(true);
  const id = () => new (require('mongoose').Types.ObjectId)().toString();
  await h.expectError(h.checkout(w, { purpose: 'contract_review', action: 'purchase', contractId: id(), versionId: id(), expectedAmount: 20000 }),
    'LawScan không còn bán lượt rà soát theo từng hợp đồng. Hãy nâng cấp gói hoặc mua thêm lượt cho gói trả phí.', 409);
  expect(await h.PaymentModel.countDocuments({ orgId: w.org.id })).toBe(0);
});
