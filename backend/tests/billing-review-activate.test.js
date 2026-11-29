// Unit test cases for SUB-11 activateContractReviewPurchase (UTCID01–UTCID12 in the test-case sheet).
const {
  start, stop, missingId, nextNumber, personal, addVersion, contractOf, addPaidReview, paidReviewOf, expectError,
  PaymentModel,
} = require('./helpers/billing');
const { activateContractReviewPurchase } = require('../dist/services/billing/contractReviewPurchase.service');

async function setup() {
  const space = await personal();
  return { space, ...(await contractOf(space)) };
}
/** A paid order for the 8-page version (2 units). */
const order = ({ space, contract, version }, fields = {}) =>
  new PaymentModel({
    orderCode: nextNumber(), orgId: space.id, createdBy: space.owner._id, purpose: 'contract_review', action: 'purchase',
    contractId: contract._id, versionId: version._id, pageCount: 8, reviewUnits: 2, amount: 20000,
    paidAt: new Date(), ...fields,
  });
const INCOMPLETE = 'Thông tin thanh toán hợp đồng chưa đầy đủ.';
const NO_VERSION = 'Không tìm thấy phiên bản hợp đồng đã thanh toán.';

/** An unused paid review of version 1 and a longer version 2 that needs one more unit. */
async function topUpSetup(fields) {
  const s = await setup();
  await addPaidReview(s.contract, s.version._id, fields);
  const next = await addVersion(s.contract, 13, 2);
  const topUp = order(s, { versionId: next._id, pageCount: 13, reviewUnits: 3, amount: 10000, topsUpPaidReview: true });
  return { ...s, next, topUp };
}

beforeAll(start);
afterAll(stop);

test('UTCID01: a paid order records the paid review with 20 included chat questions', async () => {
  const s = await setup();
  const paid = order(s);
  await activateContractReviewPurchase(paid);
  expect(await paidReviewOf(s.contract)).toMatchObject({
    orderCodes: [paid.orderCode], versionId: s.version._id, pageCount: 8, units: 2, amount: 20000,
    status: 'available', chatAllowance: 20, chatUsed: 0,
  });
});

test('UTCID02: the same order activated twice is recorded once', async () => {
  const s = await setup();
  const paid = order(s);
  await activateContractReviewPurchase(paid);
  await activateContractReviewPurchase(paid);
  expect(await paidReviewOf(s.contract)).toMatchObject({ orderCodes: [paid.orderCode], chatAllowance: 20 });
});

test('UTCID03: an extra payment moves the earlier paid review to the longer version', async () => {
  const s = await topUpSetup();
  const before = await paidReviewOf(s.contract);
  await activateContractReviewPurchase(s.topUp);
  expect(await paidReviewOf(s.contract)).toMatchObject({
    versionId: s.next._id, pageCount: 13, units: 3, amount: 30000, status: 'available',
    orderCodes: [...before.orderCodes, s.topUp.orderCode], chatAllowance: 20,
  });
});

test('UTCID04: the same extra payment activated twice is added once', async () => {
  const s = await topUpSetup();
  await activateContractReviewPurchase(s.topUp);
  await activateContractReviewPurchase(s.topUp);
  expect((await paidReviewOf(s.contract)).amount).toBe(30000);
});

test('UTCID05: an order without a page count is rejected', async () => {
  const s = await setup();
  await expectError(activateContractReviewPurchase(order(s, { pageCount: undefined })), INCOMPLETE, 409);
  expect(await paidReviewOf(s.contract)).toBeUndefined();
});

test('UTCID06: an order that is not paid is rejected', async () => {
  const s = await setup();
  await expectError(activateContractReviewPurchase(order(s, { paidAt: undefined })), INCOMPLETE, 409);
  expect(await paidReviewOf(s.contract)).toBeUndefined();
});

test('UTCID07: a version that no longer exists is rejected', async () => {
  const s = await setup();
  await expectError(activateContractReviewPurchase(order(s, { versionId: missingId() })), NO_VERSION, 409);
  expect(await paidReviewOf(s.contract)).toBeUndefined();
});

test('UTCID08: the contract of another account is rejected', async () => {
  const [s, other] = [await setup(), await setup()];
  const paid = order(s, { contractId: other.contract._id, versionId: other.version._id });
  await expectError(activateContractReviewPurchase(paid), NO_VERSION, 409);
  expect(await paidReviewOf(other.contract)).toBeUndefined();
});

test('UTCID09: a second order while a paid review is still unused is rejected', async () => {
  const s = await setup();
  await activateContractReviewPurchase(order(s));
  await expectError(activateContractReviewPurchase(order(s)), 'Hợp đồng đã có lượt rà soát đã thanh toán chưa sử dụng.', 409);
  expect((await paidReviewOf(s.contract)).orderCodes).toHaveLength(1);
});

test('UTCID10: a version whose paid review was already used cannot be paid again', async () => {
  const s = await setup();
  await addPaidReview(s.contract, s.version._id, { status: 'consumed' });
  await expectError(activateContractReviewPurchase(order(s)), 'Phiên bản hợp đồng đã được thanh toán bằng đơn khác.', 409);
});

test('UTCID11: an extra payment for a paid review that was already used is rejected', async () => {
  const s = await topUpSetup({ status: 'consumed' });
  await expectError(activateContractReviewPurchase(s.topUp), 'Lượt rà soát đã thanh toán trước không còn khả dụng.', 409);
  expect(await paidReviewOf(s.contract)).toMatchObject({ units: 2, amount: 20000 });
});

test('UTCID12: paying for a new version after a used review adds 20 more chat questions', async () => {
  const s = await setup();
  await addPaidReview(s.contract, s.version._id, { status: 'consumed', chatUsed: 20 });
  const next = await addVersion(s.contract, 8, 2);
  await activateContractReviewPurchase(order(s, { versionId: next._id }));
  expect(await paidReviewOf(s.contract)).toMatchObject({
    versionId: next._id, status: 'available', chatAllowance: 40, chatUsed: 20,
  });
});
