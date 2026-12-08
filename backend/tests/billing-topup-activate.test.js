// Unit test cases for SUB-09 activateTopUp (UTCID01–UTCID10 in the test-case sheet).
const { start, stop, business, addPeriod, periodById, expectError, openOrder, PaymentModel } = require('./helpers/billing');
const { activateTopUp } = require('../dist/services/billing/topUp.service');

/** A paid top-up order of the organization, as the payment adapter settles it. */
const topUpOrder = (space, packCode = 'business_analysis_50') =>
  openOrder(space, { purpose: 'top_up', planCode: undefined, packCode, action: 'purchase', amount: 199000, status: 'paid', isOpen: false });
const activate = async (space, fields = {}) => {
  const order = fields.order ?? (await topUpOrder(space));
  return activateTopUp({ paymentId: order.id, orgId: space.id, packCode: order.packCode, ...fields });
};
async function paidCompany(options) {
  const space = await business();
  return { space, period: await addPeriod(space, 'business_starter', options) };
}
const creditsOf = (space) => PaymentModel.countDocuments({ orgId: space.id, topUpCredit: { $exists: true } });
const bonusOf = async (period) => (await periodById(period)).analysisBonus;
const NO_ORDER = 'Không tìm thấy đơn mua thêm lượt tương ứng.';
const NO_PERIOD = 'Không tìm thấy kỳ gói để cộng lượt mua thêm.';

beforeAll(start);
afterAll(stop);

test('UTCID01: the units are added to the active paid period and recorded on the payment', async () => {
  const { space, period } = await paidCompany();
  const order = await topUpOrder(space);
  const credit = await activate(space, { order });
  expect(credit).toMatchObject({ units: 50 });
  expect(String(credit.periodId)).toBe(period.id);
  expect(await bonusOf(period)).toBe(50);
  expect((await PaymentModel.findById(order.id)).topUpCredit).toMatchObject({ units: 50 });
});

test('UTCID02: a second purchase adds to the first', async () => {
  const { space, period } = await paidCompany();
  await activate(space);
  await activate(space);
  expect(await bonusOf(period)).toBe(100);
  expect(await creditsOf(space)).toBe(2);
});

test('UTCID03: the same payment activated twice is credited once', async () => {
  const { space, period } = await paidCompany();
  const order = await topUpOrder(space);
  const first = await activate(space, { order });
  const second = await activate(space, { order });
  expect(String(second.periodId)).toBe(String(first.periodId));
  expect(second.creditedAt).toEqual(first.creditedAt);
  expect(await bonusOf(period)).toBe(50);
});

test('UTCID04: when a newer period is active the units go to that period', async () => {
  const { space, period: old } = await paidCompany({ from: -31, to: -1 });
  const active = await addPeriod(space, 'business_starter', { from: -1, to: 29 });
  await activate(space, { periodId: old.id });
  expect(await bonusOf(active)).toBe(50);
  expect(await bonusOf(old)).toBe(0);
});

test('UTCID05: a late payment without an active period is credited to the period it was bought for', async () => {
  const { space, period: ended } = await paidCompany({ from: -31, to: -1 });
  await activate(space, { periodId: ended.id });
  expect(await bonusOf(ended)).toBe(50);
});

test('UTCID06: a payment settled for another pack is rejected', async () => {
  const { space, period } = await paidCompany();
  const order = await topUpOrder(space);
  await expectError(activate(space, { order, packCode: 'business_chat_300' }), NO_ORDER, 409);
  expect((await periodById(period)).chatBonus).toBe(0);
  expect(await creditsOf(space)).toBe(0);
});

test('UTCID07: a payment of another organization is rejected', async () => {
  const [first, second] = [await paidCompany(), await paidCompany()];
  const order = await topUpOrder(first.space);
  await expectError(activate(second.space, { order }), NO_ORDER, 409);
  expect(await bonusOf(second.period)).toBe(0);
});

test('UTCID08: a pack that no longer exists is rejected', async () => {
  const { space, period } = await paidCompany();
  const order = await topUpOrder(space);
  await PaymentModel.collection.updateOne({ _id: order._id }, { $set: { packCode: 'gold' } });
  await expectError(activate(space, { order, packCode: 'gold' }), 'Gói mua thêm lượt không còn tồn tại.', 409);
  expect(await bonusOf(period)).toBe(0);
});

test('UTCID09: without any period to credit the payment is rejected', async () => {
  const space = await business();
  await expectError(activate(space), NO_PERIOD, 409);
  expect(await creditsOf(space)).toBe(0);
});

test('UTCID10: the period of another organization cannot be credited', async () => {
  const space = await business();
  const other = await paidCompany();
  await expectError(activate(space, { periodId: other.period.id }), NO_PERIOD, 409);
  expect(await bonusOf(other.period)).toBe(0);
});
