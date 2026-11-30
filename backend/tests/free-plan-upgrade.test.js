// A Free account that runs out of units cannot buy more: no top-up pack, no per-contract review.
// It has to upgrade. A paid plan out of units is pointed to a top-up pack.
const {
  start, stop, personal, addPeriod, contractOf, usage, expectError, SubscriptionPeriodModel, call,
} = require('./helpers/billing');
const { reserveUsage } = require('../dist/services/billing/usage.service');
const { getSubscription } = require('../dist/services/billing/subscription.service');
const { quoteTopUp } = require('../dist/services/billing/topUp.service');

beforeAll(start);
afterAll(stop);

/** A personal Free account that already used every free review unit of the month. */
async function exhaustedFree() {
  const space = await personal();
  const { periodId } = await getSubscription(space.id, space.id);
  await SubscriptionPeriodModel.updateOne({ _id: periodId }, { $set: { analysisUsed: 3 } });
  return { space, ...(await contractOf(space, 8)) };
}

test('a Free account out of units is told to upgrade, not to buy units', async () => {
  const { space, contract } = await exhaustedFree();
  await expectError(reserveUsage(usage(space, 'analysis', contract)),
    'Không đủ lượt rà soát AI. Cần 2 lượt, còn 0 lượt trong kỳ. Gói miễn phí không mua thêm lượt được. Vui lòng nâng cấp gói hoặc chờ kỳ tiếp theo.',
    403, 'ANALYSIS_QUOTA_EXHAUSTED');
});

test('a Free account cannot buy a top-up pack or a per-contract review', async () => {
  const { space, contract, version } = await exhaustedFree();
  await expectError(quoteTopUp(space.id, 'personal_analysis_10'),
    'Cần gói trả phí đang hoạt động để mua thêm lượt. Vui lòng mua hoặc nâng cấp gói.', 403, 'PAID_PLAN_REQUIRED');
  const response = await call('post', `/organizations/${space.id}/payments`, space.owner, {
    purpose: 'contract_review', action: 'purchase', contractId: contract.id, versionId: version.id, expectedAmount: 20000,
  }).set('Idempotency-Key', 'free-review-key');
  expect(response.status).toBe(409);
  expect(response.body.error).toMatchObject({ code: 'CONTRACT_REVIEW_PURCHASE_CLOSED' });
});

test('a Pro account out of units keeps the option to buy more units', async () => {
  const space = await personal();
  await addPeriod(space, 'personal_pro', { analysisUsed: 30 });
  const { contract } = await contractOf(space, 8);
  await expectError(reserveUsage(usage(space, 'analysis', contract)),
    'Không đủ lượt rà soát AI. Cần 2 lượt, còn 0 lượt trong kỳ. Vui lòng mua thêm lượt, nâng cấp gói hoặc chờ kỳ tiếp theo.',
    403, 'ANALYSIS_QUOTA_EXHAUSTED');
  expect((await quoteTopUp(space.id, 'personal_analysis_10')).pack.code).toBe('personal_analysis_10');
});
