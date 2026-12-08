// Shared setup for the expert verification test cases (EXP-01 to EXP-16). Builds on the
// segmented contract helpers: a reviewed labor contract with AI findings, a requester and experts.
const segmented = require('./segmented');
const { randomUUID } = require('crypto');
const { UserModel } = require('../../dist/models/user.model');
const { ExpertReviewModel } = require('../../dist/models/expertReview.model');
const { ExpertWorkRecordModel } = require('../../dist/models/expertWorkRecord.model');
const verification = require('../../dist/services/review/verification.service');
const { PlanModel, SubscriptionPeriodModel } = require('../../dist/models/subscription.model');

let sequence = 0;
/** An active expert account. */
const expert = (name = `Chuyên gia ${++sequence}`) => segmented.account('expert', undefined, { name });
/** The access token payload of an account, as the chat service receives it. */
const actorOf = (user, orgId) => ({ sub: user.id, role: user.roleCode, ...(orgId ? { orgId } : {}) });

const DAY = 24 * 60 * 60 * 1000;
/** Gives the workspace a current paid period of `planCode`; expert verification is a paid-plan benefit. */
async function subscribe(space, planCode = space.personal ? 'personal_pro' : 'business_starter') {
  const plan = await PlanModel.findOne({ code: planCode }).lean();
  const now = Date.now();
  return SubscriptionPeriodModel.create({ orgId: space.id, key: `expert-case:${space.id}:${++sequence}`, plan, startsAt: new Date(now - DAY), endsAt: new Date(now + 30 * DAY) });
}

/**
 * A labor contract with a completed, full review and `findings` AI findings on clause 3, in a
 * personal Pro workspace unless `space` is given. `plan: null` leaves the workspace without a paid plan.
 */
async function reviewed({ findings = 2, space, plan } = {}) {
  const ctx = await segmented.segmentedContract({ space });
  if (plan !== null) await subscribe(ctx.space, plan);
  await segmented.completeReview(ctx, { result: { clauseCount: ctx.clauses.length, partial: false } });
  ctx.findings = [];
  for (let i = 0; i < findings; i++)
    ctx.findings.push(await segmented.addFinding(ctx, { clauseIndex: 2, checkCode: `TL-0${i + 1}`, title: `Phát hiện số ${i + 1}` }));
  ctx.review = String(ctx.reviewId);
  ctx.requester = ctx.space.owner;
  return ctx;
}
/** The requester sends the review to verification. */
const request = (ctx, note, shareOriginalFile = false) =>
  verification.requestVerification(ctx.space.id, ctx.requester.id, ctx.review, note, shareOriginalFile);
/** A review sent to verification and not yet claimed. */
async function requested(options = {}) {
  const ctx = await reviewed(options);
  ctx.expert = await expert();
  await request(ctx, options.note, options.shareOriginalFile);
  return ctx;
}
/** A review claimed by `ctx.expert`. */
async function claimed(options = {}) {
  const ctx = await requested(options);
  await verification.startVerification(ctx.expert.id, ctx.review);
  return ctx;
}
/** Confirms every AI finding of the review. */
const confirmAll = (ctx) =>
  Promise.all(ctx.findings.map((finding) => verification.decideFinding(ctx.expert.id, ctx.review, finding.id, { verdict: 'confirmed' })));
const sessionOf = (ctx) => ExpertReviewModel.findOne({ reviewId: ctx.reviewId }).lean();
const message = (content, attempt = 1, clientMessageId = randomUUID()) => ({ attempt, clientMessageId, content });
/** The expert actions recorded on a finding, oldest first (stored on the verification session). */
async function actionsOf(finding) {
  const id = String(finding._id ?? finding);
  const sessions = await ExpertReviewModel.find({ 'actions.riskFindingId': id }).select('+actions').lean();
  return sessions
    .flatMap((session) => session.actions)
    .filter((action) => String(action.riskFindingId) === id)
    .sort((a, b) => a.createdAt - b.createdAt);
}
/** The chat messages of a contract's verification sessions, in sending order. */
async function messagesOf(contractId) {
  const sessions = await ExpertReviewModel.find({ contractId }).select('+messages').lean();
  return sessions.flatMap((session) => session.messages ?? []).sort((a, b) => a.attempt - b.attempt || a.sequence - b.sequence);
}

module.exports = {
  ...segmented, ...verification, addAiFinding: segmented.addFinding, UserModel, ExpertReviewModel, ExpertWorkRecordModel,
  expert, actorOf, subscribe, reviewed, request, requested, claimed, confirmAll, sessionOf, message, actionsOf, messagesOf, randomUUID,
};
