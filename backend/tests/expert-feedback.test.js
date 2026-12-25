// Ratings a requester gives after an expert finishes a verification.
const express = require('express');
const http = require('supertest');
const {
  start, stop, requested, claimed, expert, personal, account, expectError, actorOf, request, startVerification,
  returnVerification, approveVerification, confirmAll,
} = require('./helpers/experts');
const feedback = require('../dist/services/review/expertFeedback.service');
const { ExpertFeedbackModel } = require('../dist/models/expertFeedback.model');
const { deleteContract } = require('../dist/services/contract/contract.service');
const { errorHandler } = require('../dist/middlewares/errorHandler');

const DAY = 24 * 60 * 60 * 1000;
let app;
beforeAll(async () => {
  await start();
  await ExpertFeedbackModel.init();
  app = express();
  app.use(express.json());
  app.use('/reviews', require('../dist/routes/review.routes').default);
  app.use('/expert-feedback', require('../dist/routes/expertFeedback.routes').default);
  app.use(errorHandler);
});
afterAll(stop);

const save = (ctx, fields = {}, actor = actorOf(ctx.requester)) =>
  feedback.saveExpertFeedback(actor, ctx.review, { attempt: 1, rating: 5, ...fields });
const read = (ctx, attempt) => feedback.getExpertFeedback(actorOf(ctx.requester), ctx.review, attempt);
async function approved() {
  const ctx = await claimed();
  await confirmAll(ctx);
  await approveVerification(ctx.expert.id, ctx.review);
  return ctx;
}
const age = (ctx, days) =>
  ExpertFeedbackModel.collection.updateOne({ reviewId: ctx.reviewId }, { $set: { createdAt: new Date(Date.now() - days * DAY) } });
const bearer = (user) => `Bearer ${user.testSession.accessToken}`;
const own = (id, fields = {}) => feedback.listOwnFeedback(id, { period: 'all', page: 1, limit: 10, ...fields });
const managed = (fields = {}) => feedback.listManagedFeedback({ period: 'all', page: 1, limit: 50, ...fields });

test('the requester rates a finished verification and the comment is encrypted at rest', async () => {
  const ctx = await approved();
  expect(await read(ctx)).toMatchObject({ canRate: true, feedback: null });
  const saved = await save(ctx, { rating: 4, comment: 'Giải thích dễ hiểu.' });
  expect(saved).toMatchObject({ created: true, canRate: true, feedback: { rating: 4, comment: 'Giải thích dễ hiểu.', result: 'approved' } });
  const raw = await ExpertFeedbackModel.collection.findOne({ reviewId: ctx.reviewId });
  expect(raw.comment).toMatch(/^enc:v1:/);
  expect(String(raw.expertId)).toBe(ctx.expert.id);
});

test('nothing can be rated before the expert finishes', async () => {
  for (const ctx of [await requested(), await claimed()]) {
    expect(await read(ctx)).toMatchObject({ canRate: false });
    await expectError(save(ctx), 'Chỉ có thể đánh giá sau khi chuyên gia kết thúc lần xác minh.', 409);
  }
});

test('a rating can be changed for 7 days, encrypted again, and is then locked', async () => {
  const ctx = await approved();
  await save(ctx, { rating: 2, comment: 'Trả lời chậm.' });
  await age(ctx, 6);
  expect(await save(ctx, { rating: 3, comment: 'Đã rõ hơn.' })).toMatchObject({ created: false, feedback: { rating: 3, comment: 'Đã rõ hơn.' } });
  expect((await ExpertFeedbackModel.collection.findOne({ reviewId: ctx.reviewId })).comment).toMatch(/^enc:v1:/);
  expect((await save(ctx, { rating: 5 })).feedback).toMatchObject({ rating: 5, comment: null });
  await age(ctx, 8);
  await expectError(save(ctx, { rating: 1, comment: 'Đổi ý.' }), 'Đánh giá chỉ sửa được trong 7 ngày sau khi gửi.', 409);
  expect(await read(ctx)).toMatchObject({ canRate: false, feedback: { rating: 5 } });
  expect(await ExpertFeedbackModel.countDocuments({ reviewId: ctx.reviewId })).toBe(1);
});

test('two submissions at the same time store one rating', async () => {
  const ctx = await approved();
  await Promise.allSettled([save(ctx), save(ctx), save(ctx)]);
  expect(await ExpertFeedbackModel.countDocuments({ reviewId: ctx.reviewId })).toBe(1);
});

test('each attempt is rated for the expert who handled it', async () => {
  const ctx = await claimed();
  await returnVerification(ctx.expert.id, ctx.review, 'Thiếu phụ lục.');
  await request(ctx);
  const second = await expert();
  await startVerification(second.id, ctx.review);
  await save(ctx, { attempt: 1, rating: 2, comment: 'Bị trả lại quá lâu.' });
  await expectError(save(ctx, { attempt: 2 }), 'Chỉ có thể đánh giá sau khi chuyên gia kết thúc lần xác minh.', 409);
  await Promise.all(ctx.findings.map((finding) => require('../dist/services/review/verification.service')
    .decideFinding(second.id, ctx.review, finding.id, { verdict: 'confirmed' })));
  await approveVerification(second.id, ctx.review);
  await save(ctx, { attempt: 2, rating: 5 });
  expect(await own(ctx.expert.id)).toMatchObject({ summary: { average: 2, count: 1, lowCount: 1 }, items: [{ result: 'returned' }] });
  expect(await own(second.id)).toMatchObject({ summary: { average: 5, count: 1, lowCount: 0 }, items: [{ result: 'approved', comment: null }] });
});

test('the assigned expert and strangers cannot rate', async () => {
  const ctx = await approved();
  const stranger = await personal();
  await expectError(save(ctx, {}, actorOf(ctx.expert)), 'Chỉ người gửi yêu cầu được đánh giá chuyên gia.', 403);
  await expectError(save(ctx, {}, actorOf(stranger.owner)), 'Không tìm thấy cuộc trò chuyện.', 404);
});

test('managers see every expert, with averages, low ratings and filters', async () => {
  const [good, bad] = [await approved(), await approved()];
  const idle = await expert('Chuyên gia chưa có đánh giá');
  await save(good, { rating: 5 });
  await save(bad, { rating: 1, comment: 'Không trả lời câu hỏi.' });
  const table = await feedback.listExpertRatings('month');
  const row = (id) => table.find((item) => item.id === id);
  expect(row(good.expert.id)).toMatchObject({ average: 5, count: 1, lowCount: 0 });
  expect(row(bad.expert.id)).toMatchObject({ average: 1, count: 1, lowCount: 1 });
  expect(row(idle.id)).toMatchObject({ average: null, count: 0, lowCount: 0 });
  expect(table.indexOf(row(good.expert.id))).toBeLessThan(table.indexOf(row(bad.expert.id)));

  const low = await managed({ rating: 'low' });
  expect(low.items.every((item) => item.rating <= 2)).toBe(true);
  expect(low.items).toContainEqual(expect.objectContaining({
    comment: 'Không trả lời câu hỏi.', expert: { id: bad.expert.id, name: bad.expert.name }, requesterName: bad.requester.name,
  }));
  expect(await managed({ expertId: good.expert.id })).toMatchObject({ total: 1, items: [{ rating: 5 }] });
  expect(await managed({ expertId: good.expert.id, rating: '4' })).toMatchObject({ total: 0, items: [] });

  await age(good, 800);
  expect((await managed({ expertId: good.expert.id, period: 'year' })).total).toBe(0);
  expect((await managed({ expertId: good.expert.id })).total).toBe(1);
});

test('deleting the contract keeps the stars but removes the comment', async () => {
  const ctx = await approved();
  await save(ctx, { rating: 2, comment: 'Điều 3 chưa được giải thích.' });
  await deleteContract(ctx.space.id, String(ctx.contract._id));
  expect(await own(ctx.expert.id)).toMatchObject({ summary: { average: 2, count: 1 }, items: [{ rating: 2, comment: null }] });
});

test('routes validate input and enforce roles', async () => {
  const ctx = await approved();
  const path = `/reviews/${ctx.review}/verification/feedback`;
  const put = (user, body) => http(app).put(path).set('Authorization', bearer(user)).send(body);
  for (const body of [
    { attempt: 1, rating: 0 }, { attempt: 1, rating: 6 }, { attempt: 1, rating: 4.5 }, { rating: 5 },
    { attempt: 1, rating: 2 }, { attempt: 1, rating: 1, comment: '   ' }, { attempt: 1, rating: 5, comment: 'a'.repeat(1001) },
    { attempt: 1, rating: 5, comment: 'enc:v1:x' }, { attempt: 1, rating: 5, expertId: ctx.expert.id },
  ]) expect((await put(ctx.requester, body)).status).toBe(400);
  expect((await put(ctx.requester, { attempt: 1, rating: 5 })).status).toBe(201);
  expect((await put(ctx.requester, { attempt: 1, rating: 4 })).status).toBe(200);
  expect((await put(ctx.expert, { attempt: 1, rating: 5 })).status).toBe(403);
  const read = await http(app).get(`${path}?attempt=1`).set('Authorization', bearer(ctx.requester));
  expect(read.body.data).toMatchObject({ canRate: true, feedback: { rating: 4 } });

  const manager = await account('manager');
  const get = (url, user) => http(app).get(url).set('Authorization', bearer(user));
  const mine = await get('/expert-feedback/mine?period=month', ctx.expert);
  expect(mine.body).toMatchObject({ success: true, data: [{ rating: 4 }], meta: { page: 1, total: 1, totalPages: 1, summary: { average: 4, count: 1, lowCount: 0 } } });
  expect((await get('/expert-feedback', manager)).status).toBe(200);
  expect((await get('/expert-feedback/experts?period=all', manager)).status).toBe(200);
  for (const [url, user] of [
    ['/expert-feedback', ctx.expert], ['/expert-feedback/experts', ctx.expert], ['/expert-feedback', ctx.requester],
    ['/expert-feedback/experts', ctx.requester], ['/expert-feedback/mine', manager], ['/expert-feedback/mine', ctx.requester],
  ]) expect((await get(url, user)).status).toBe(403);
  expect((await get('/expert-feedback?rating=9', manager)).status).toBe(400);
  expect((await http(app).get('/expert-feedback')).status).toBe(401);
});
