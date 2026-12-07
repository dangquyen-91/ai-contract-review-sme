// Shared setup for the dashboard, report and administration UTCID tests (RPT, ADM).
// No queue in tests: no review job waits in Redis and no worker is alive.
jest.mock('../../dist/services/review/reviewWorker.service', () => ({
  ...jest.requireActual('../../dist/services/review/reviewWorker.service'),
  removeIdleReviewJob: jest.fn(async () => false),
  isReviewJobAlive: jest.fn(async () => false),
}));
const mongoose = require('mongoose');
const members = require('./invitations');
const { ContractModel } = require('../../dist/models/contract.model');
const { ContractVersionModel } = require('../../dist/models/contractVersion.model');
const { ReviewModel } = require('../../dist/models/review.model');
const { ExpertReviewModel } = require('../../dist/models/expertReview.model');
const { ExpertWorkRecordModel } = require('../../dist/models/expertWorkRecord.model');
const { LegalSourceModel } = require('../../dist/models/legalSource.model');
const { PaymentModel } = require('../../dist/models/payment.model');
const { UsageRunModel } = require('../../dist/models/subscription.model');
const { AuditEventModel } = require('../../dist/models/auditEvent.model');

const MINUTE = 60_000;
/** A new ObjectId, or the ObjectId of the given hex string. */
const id = (value) => new mongoose.Types.ObjectId(value);
let sequence = 0;

async function start() {
  await members.start();
  await Promise.all([ContractModel.init(), ReviewModel.init(), PaymentModel.init(), AuditEventModel.init()]);
}

/** Removes the records the report tests insert, keeping the seeded plans and roles. */
async function clearRecords() {
  await Promise.all(
    [ContractModel, ContractVersionModel, ReviewModel, ExpertReviewModel, ExpertWorkRecordModel, LegalSourceModel,
      PaymentModel, UsageRunModel, AuditEventModel, members.OrganizationModel, members.UserModel, members.MembershipModel]
      .map((model) => model.deleteMany({})),
  );
}

/** A signed-in person as the services see them: `{ sub, role, orgId }`. */
const actorOf = (user, orgId) => ({ sub: user.id, role: user.roleCode, ...(orgId ? { orgId: String(orgId) } : {}) });
const actor = (role, orgId) => ({ sub: String(id()), role, ...(orgId ? { orgId: String(orgId) } : {}) });

/** Stored records written straight to the collections, as the workers leave them. */
const insert = (model, rows) => model.collection.insertMany(rows.map((row) => ({ _id: id(), ...row })));
const reviewRow = (fields) => ({ _id: id(), contractId: id(), idempotencyKey: `review-${++sequence}`, createdAt: new Date(), ...fields });
const paymentRow = (fields) => ({ orderCode: ++sequence, idempotencyKey: `payment-${sequence}`, isOpen: false, currency: 'VND', ...fields });
const usageRow = (fields) => ({ idempotencyKey: `usage-${++sequence}`, ...fields });

/** Calls an Express controller with a fake request and records what it answered. */
async function handle(handler, { user, params = {}, query = {}, body = {} } = {}) {
  const res = {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; },
  };
  let error;
  await handler({ user, params, query, body }, res, (failure) => { error = failure; });
  return { status: res.statusCode, body: res.body, error };
}

async function expectError(pending, message, status) {
  const result = await Promise.resolve(pending).catch((error) => error);
  expect(result).toMatchObject({ message, statusCode: status });
  return result;
}

module.exports = {
  ...members, start, clearRecords, actorOf, actor, insert, reviewRow, paymentRow, usageRow, handle, expectError, id, MINUTE,
  worker: require('../../dist/services/review/reviewWorker.service'),
  ContractModel, ContractVersionModel, ReviewModel, ExpertReviewModel, ExpertWorkRecordModel, LegalSourceModel,
  PaymentModel, UsageRunModel, AuditEventModel,
};
