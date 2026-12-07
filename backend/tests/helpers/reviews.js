// Shared setup for the review test cases (REV-01 to REV-06). Builds on the contract helpers
// and replaces the BullMQ review queue with an in-memory one whose job states tests control.
const contracts = require('./contracts');
const mongoose = require('mongoose');
const { addPeriod, periodById } = require('./billing');
const { UsageRunModel, SubscriptionPeriodModel } = require('../../dist/models/subscription.model');
const { ExpertReviewModel } = require('../../dist/models/expertReview.model');

/** Jobs of the fake review queue: job ID → { state, data, removed }. */
const jobs = new Map();
const fakeQueue = {
  name: 'review',
  getJob: async (id) => {
    const job = jobs.get(id);
    if (!job || job.removed) return undefined;
    return {
      id,
      data: job.data,
      getState: async () => job.state,
      remove: async () => {
        if (job.state === 'active') throw new Error('Job is locked');
        job.removed = true;
      },
    };
  },
};
contracts.queue.createQueue.mockImplementation(() => fakeQueue);
contracts.queue.addJobWithTimeout.mockImplementation(async (_queue, name, data, options) => {
  jobs.set(options.jobId, { state: 'waiting', data });
  return { id: options.jobId, name, data };
});
/** Puts a job for `reviewId` in the queue with this state (waiting, active, delayed, failed…). */
const setJob = (reviewId, state) => jobs.set(String(reviewId), { state, data: { reviewId: String(reviewId) } });
const jobOf = (reviewId) => jobs.get(String(reviewId));

/** A personal Pro account with a stored contract of `pages` pages ready for review. */
async function readyContract({ pages = 8, period = {}, contract = {} } = {}) {
  const space = await contracts.personal();
  const plan = await addPeriod(space, 'personal_pro', period);
  const { contract: stored, version } = await contracts.addContract(space, { pages, ...contract });
  return { space, plan, contract: stored, version };
}
const reviewInput = (ready, fields = {}) => ({
  orgId: ready.space.id,
  userId: ready.space.owner.id,
  contractId: ready.contract.id,
  idempotencyKey: `review-key-${Math.random().toString(36).slice(2)}`,
  ...fields,
});
/** Stores a review of the ready contract with these fields. */
const storedReview = (ready, fields = {}) =>
  contracts.ReviewModel.create({
    orgId: ready.space.id,
    contractId: ready.contract._id,
    versionId: ready.version._id,
    requestedBy: ready.space.owner._id,
    idempotencyKey: `stored-${Math.random().toString(36).slice(2)}`,
    usageRunId: new mongoose.Types.ObjectId(),
    ...fields,
  });
const openVerification = (ready, review) =>
  ExpertReviewModel.create({
    reviewId: review._id,
    contractId: ready.contract._id,
    orgId: ready.space.id,
    status: 'requested',
    requestedBy: ready.space.owner._id,
    requestedAt: new Date(),
  });

module.exports = {
  ...contracts, mongoose, jobs, setJob, jobOf, readyContract, reviewInput, storedReview, openVerification, periodById,
  UsageRunModel, SubscriptionPeriodModel,
};
