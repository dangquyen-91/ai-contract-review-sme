// Unit test cases for CON-06 deleteContract (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/contracts');
const { PaymentModel } = require('../dist/models/payment.model');

const BLOCKED = 'Hợp đồng có đơn thanh toán đang chờ hoặc quyền rà soát đã mua chưa sử dụng. Hãy hủy đơn đang chờ hoặc hoàn tất rà soát trước khi xóa.';
const remove = (w, contract, user = w.owner) => h.call('delete', `/contracts/${contract.id}`, user);

beforeAll(async () => {
  await h.start();
  await PaymentModel.init();
});
afterAll(h.stop);
beforeEach(() => jest.clearAllMocks());

test('UTCID01: the Owner deletes a contract; its versions, reviews and stored files are removed', async () => {
  const w = await h.business();
  const { contract, version } = await h.addContract(w);
  await h.completedReview(w, contract, version);
  expect((await remove(w, contract)).status).toBe(204);
  expect(await h.ContractModel.exists({ _id: contract._id })).toBeNull();
  expect(await h.ContractVersionModel.countDocuments({ contractId: contract._id })).toBe(0);
  expect(await h.ReviewModel.countDocuments({ contractId: contract._id })).toBe(0);
  expect(h.storage.deleteContractFile).toHaveBeenCalledTimes(1);
});

test('UTCID02: Staff of the organization can delete a contract', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  expect((await remove(w, contract, await h.account('staff', w.company._id))).status).toBe(204);
});

test('UTCID03: a contract with a pending checkout cannot be deleted', async () => {
  const p = await h.personal();
  const { contract, version } = await h.addContract(p);
  await PaymentModel.create({
    orderCode: 990001, orgId: p.id, createdBy: p.owner._id, idempotencyKey: 'delete-order', purpose: 'contract_review',
    contractId: contract._id, versionId: version._id, reviewUnits: 1, action: 'purchase', amount: 10000, status: 'pending',
    expiresAt: new Date(Date.now() + 60000),
  });
  await h.expectError(remove(p, contract), BLOCKED, 409);
});

test('UTCID04: a contract with an unused paid review cannot be deleted', async () => {
  const p = await h.personal();
  const { contract, version } = await h.addContract(p);
  await h.ContractModel.updateOne({ _id: contract._id }, {
    paidReview: { versionId: version._id, pageCount: 2, units: 1, amount: 10000, status: 'available', orderCodes: [990002] },
  });
  await h.expectError(remove(p, contract), BLOCKED, 409);
});

test('UTCID05: a contract of another organization is not found', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(await h.business('Công ty Khác'));
  await h.expectError(remove(w, contract), 'Không tìm thấy hợp đồng.', 404);
});

test('UTCID06: a Manager cannot delete contracts', async () => {
  const w = await h.business();
  const { contract } = await h.addContract(w);
  await h.expectError(remove(w, contract, await h.account('manager')), 'Bạn không có quyền thực hiện thao tác này.', 403);
});

test('UTCID07: a signed-out request is rejected', async () => {
  await h.expectError(h.call('delete', `/contracts/${h.missingId()}`), 'Vui lòng đăng nhập để tiếp tục.', 401);
});
