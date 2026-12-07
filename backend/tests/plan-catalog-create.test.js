// Unit test cases for SUB-19 createPlan (UTCID01–UTCID12 in the test-case sheet).
const { start, stop, call, errorOf, account, business, addPeriod } = require('./helpers/billing');
const { PlanModel } = require('../dist/models/subscription.model');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { quotePlanCheckout } = require('../dist/services/billing/subscription.service');

const CODE_RULE = 'Mã gói dài 3–40 ký tự, bắt đầu bằng chữ thường, chỉ gồm chữ thường không dấu, số và dấu gạch dưới.';
const SAME_PRICE = 'Mỗi gói cùng loại tài khoản phải có giá khác nhau, vì hệ thống dựa vào giá để xác định nâng hay hạ gói.';
const MIN_PRICE = 'Giá gói trả phí tối thiểu 2.000 đồng.';
let manager, sequence = 0, price = 1_500_000;

/** A new business plan; code, name and price are unique unless given. */
const newPlan = (fields = {}) => ({
  code: `business_custom_${++sequence}`, name: `Doanh nghiệp Mở rộng ${sequence}`, audience: 'business', price: (price += 1000),
  analysisLimit: 1200, draftingLimit: 600, chatLimit: 5000, memberLimit: 40, expertSupport: true, ...fields,
});
const create = (body, user = manager) => call('post', '/plan-catalog/plans', user, body);
const expectRejected = (response, status, message, code) => {
  expect(response.status).toBe(status);
  expect(errorOf(response)).toBe(message);
  if (code) expect(response.body.error.code).toBe(code);
};

beforeAll(async () => {
  await start();
  manager = await account('manager');
});
afterAll(stop);

test('UTCID01: a Manager adds a business plan; it is on sale, listed in the catalog and the price list, and audited', async () => {
  const body = newPlan({ code: 'business_enterprise', name: 'Doanh nghiệp Lớn', price: 2_499_000 });
  const response = await create(body);
  expect(response.status).toBe(201);
  expect(response.body.data).toMatchObject({ ...body, currency: 'VND', isActive: true });
  expect((await call('get', '/plan-catalog', manager)).body.data.plans.map((plan) => plan.code)).toContain('business_enterprise');
  expect((await call('get', '/plans')).body.data.map((plan) => plan.code)).toContain('business_enterprise');
  const event = await AuditEventModel.findOne({ action: 'plan.create', 'target.id': 'business_enterprise' }).lean();
  expect(event).toMatchObject({ actorRole: 'manager', target: { type: 'plan', label: 'Doanh nghiệp Lớn' } });
  expect(event.changes.price).toEqual({ from: null, to: 2_499_000 });
});

test('UTCID02: an organization can buy the new plan and upgrade to it from a cheaper plan', async () => {
  const { body } = await create(newPlan({ price: 1_999_000 }));
  const fresh = await business();
  expect(await quotePlanCheckout(fresh.owner.id, fresh.id, body.data.code)).toMatchObject({ action: 'purchase', amount: 1_999_000, blockReason: null });
  const onPro = await business();
  await addPeriod(onPro, 'business_pro', { from: -15, to: 15 });
  expect(await quotePlanCheckout(onPro.owner.id, onPro.id, body.data.code)).toMatchObject({ action: 'upgrade', listPrice: 1_999_000, blockReason: null });
});

test('UTCID03: a personal plan with one member and at least one drafting unit is accepted; expert support defaults to off', async () => {
  const { expertSupport, ...body } = newPlan({ code: 'personal_plus', name: 'Cá nhân Plus', audience: 'personal', price: 49000, memberLimit: 1, draftingLimit: 1 });
  const response = await create(body);
  expect(response.status).toBe(201);
  expect(response.body.data).toMatchObject({ code: 'personal_plus', audience: 'personal', expertSupport: false });
});

test('UTCID04: a code already used, or the code of the business trial, is rejected', async () => {
  expectRejected(await create(newPlan({ code: 'personal_pro' })), 409, 'Mã gói này đã tồn tại. Vui lòng chọn mã khác.', 'PLAN_CODE_TAKEN');
  expectRejected(await create(newPlan({ code: 'business_trial' })), 400, 'Gói dùng thử được hệ thống cấp và không thể quản lý tại đây.');
  expect(await PlanModel.countDocuments({ code: 'personal_pro' })).toBe(1);
});

test('UTCID05: codes with capitals, spaces, accents, a leading digit or fewer than 3 characters are rejected', async () => {
  for (const code of ['Business_VIP', 'goi vip', 'gói_vip', '1business', 'ab']) {
    expectRejected(await create(newPlan({ code })), 400, CODE_RULE);
  }
  expect((await create(newPlan({ code: 'abc' }))).status).toBe(201);
});

test('UTCID06: a paid plan at 2.000 đ is accepted; 1.999 đ and a free plan are rejected', async () => {
  expectRejected(await create(newPlan({ price: 1999 })), 400, MIN_PRICE);
  expectRejected(await create(newPlan({ price: 0 })), 400, MIN_PRICE);
  expect((await create(newPlan({ price: 2000 }))).status).toBe(201);
});

test('UTCID07: a price already used by a plan of the same audience is rejected', async () => {
  expectRejected(await create(newPlan({ price: 999000 })), 400, SAME_PRICE);
  // business_pro costs 999.000 đ, but a personal plan may cost the same.
  const personal = newPlan({ code: 'personal_same_price', name: 'Cá nhân Giá Trùng', audience: 'personal', price: 999000, memberLimit: 1 });
  expect((await create(personal)).status).toBe(201);
});

test('UTCID08: a name already used by another plan is rejected, whatever its letter case', async () => {
  expectRejected(await create(newPlan({ name: 'business pro' })), 409, 'Tên gói này đã được dùng. Vui lòng chọn tên khác.', 'PLAN_NAME_TAKEN');
});

test('UTCID09: a personal plan with two members or without drafting units is rejected', async () => {
  const personal = { audience: 'personal', price: 59000, memberLimit: 1, draftingLimit: 2 };
  expectRejected(await create(newPlan({ ...personal, memberLimit: 2 })), 400, 'Gói cá nhân chỉ có 1 thành viên.');
  expectRejected(await create(newPlan({ ...personal, draftingLimit: 0 })), 400, 'Gói cá nhân cần ít nhất 1 lượt soạn hợp đồng.');
});

test('UTCID10: a missing limit or an unknown field is rejected', async () => {
  const { chatLimit, ...withoutChat } = newPlan();
  expect((await create(withoutChat)).status).toBe(400);
  expect((await create(newPlan({ currency: 'USD' }))).status).toBe(400);
  expect((await create(newPlan({ audience: 'enterprise' }))).status).toBe(400);
});

test('UTCID11: only a Manager can add plans', async () => {
  for (const role of ['administrator', 'owner', 'user']) {
    const body = newPlan();
    expect((await create(body, await account(role))).status).toBe(403);
    expect(await PlanModel.exists({ code: body.code })).toBeNull();
  }
});

test('UTCID12: a request without a token is rejected', async () => {
  const response = await call('post', '/plan-catalog/plans', undefined, newPlan());
  expect(response.status).toBe(401);
  expect(errorOf(response)).toBe('Vui lòng đăng nhập để tiếp tục.');
});
