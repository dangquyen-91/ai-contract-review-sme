// Online meetings between a requester and the expert: booking, confirmation, minutes and closing.
const express = require('express');
const http = require('supertest');
const {
  start, stop, requested, claimed, expert, personal, actorOf, expectError, request, startVerification,
  returnVerification, approveVerification, confirmAll,
} = require('./helpers/experts');
const meetings = require('../dist/services/review/expertMeeting.service');
const { ExpertMeetingModel } = require('../dist/models/expertMeeting.model');
const { bookExpertMeetingSchema, updateExpertMeetingSchema } = require('../dist/validations/expertMeeting.validation');
const { deleteContract } = require('../dist/services/contract/contract.service');
const { errorHandler } = require('../dist/middlewares/errorHandler');

const MINUTE = 60 * 1000;
const HALF_HOUR = 30 * MINUTE;
const LINK = 'https://meet.google.com/abc-defg-hij';
const CHANGED = 'Lịch gặp đã thay đổi hoặc chưa đến lúc thực hiện thao tác này. Vui lòng tải lại.';
const OPEN = 'Còn lịch gặp online chưa kết thúc. Hãy ghi biên bản, từ chối hoặc hủy lịch trước khi hoàn tất.';
let app;
beforeAll(async () => {
  await start();
  await ExpertMeetingModel.init();
  app = express();
  app.use(express.json());
  app.use('/reviews', require('../dist/routes/review.routes').default);
  app.use(errorHandler);
});
afterAll(stop);

/** The start of the n-th half hour from now. */
const slot = (n) => new Date((Math.floor(Date.now() / HALF_HOUR) + n) * HALF_HOUR);
const book = (ctx, slots = [slot(2), slot(4)], actor = actorOf(ctx.requester)) =>
  meetings.bookExpertMeeting(actor, ctx.review, { attempt: 1, question: 'Điều 5 phạt 8% có ổn không?', slots });
const read = (ctx, user) => meetings.getExpertMeeting(actorOf(user), ctx.review);
const act = async (ctx, user, action, fields = {}) => {
  const { meeting } = await read(ctx, user);
  return meetings.updateExpertMeeting(actorOf(user), ctx.review, { attempt: 1, meetingId: meeting.id, action, ...fields });
};
async function confirmed(startsAt = slot(2)) {
  const ctx = await claimed();
  await book(ctx, [startsAt, slot(40)]);
  await act(ctx, ctx.expert, 'confirm', { startsAt, link: LINK });
  return ctx;
}
/** Moves the confirmed meeting so that it started `minutes` ago (negative: starts later). */
const startedAgo = (ctx, minutes) =>
  ExpertMeetingModel.collection.updateOne({ reviewId: ctx.reviewId }, { $set: { startsAt: new Date(Date.now() - minutes * MINUTE) } });
const bearer = (user) => `Bearer ${user.testSession.accessToken}`;

test('the requester books, the expert confirms, and both can join; private text is encrypted', async () => {
  const ctx = await claimed();
  expect((await read(ctx, ctx.requester)).permissions.canBook).toBe(true);
  expect((await read(ctx, ctx.expert)).permissions.canBook).toBe(false);
  await book(ctx);
  expect(await read(ctx, ctx.requester)).toMatchObject({
    meeting: { status: 'proposed', link: null }, permissions: { canBook: false, canConfirm: false, canCancel: true },
  });
  expect((await read(ctx, ctx.expert)).permissions).toMatchObject({ canConfirm: true, canCancel: false });
  await act(ctx, ctx.expert, 'confirm', { startsAt: slot(4), link: LINK });
  await startedAgo(ctx, -16);
  for (const user of [ctx.requester, ctx.expert])
    expect(await read(ctx, user)).toMatchObject({ meeting: { status: 'confirmed', link: LINK }, permissions: { canJoin: false } });
  await startedAgo(ctx, -14);
  for (const user of [ctx.requester, ctx.expert]) expect((await read(ctx, user)).permissions.canJoin).toBe(true);
  const raw = await ExpertMeetingModel.collection.findOne({ reviewId: ctx.reviewId });
  expect(raw.question).toMatch(/^enc:v1:/);
  expect(raw.link).toMatch(/^enc:v1:/);
});

test('booking needs a running verification, its requester, and times ahead within 14 days', async () => {
  const waiting = await requested();
  await expectError(book(waiting), 'Chỉ có thể hẹn gặp khi chuyên gia đang xác minh. Vui lòng tải lại.', 409);
  const ctx = await claimed();
  await expectError(book(ctx, undefined, actorOf(ctx.expert)), 'Chỉ người gửi yêu cầu được đặt lịch gặp.', 403);
  await expectError(book(ctx, undefined, actorOf((await personal()).owner)), 'Không tìm thấy cuộc trò chuyện.', 404);
  await expectError(book(ctx, [slot(0), slot(2)]), 'Giờ gặp đã qua. Vui lòng chọn giờ khác.', 400);
  await expectError(book(ctx, [slot(2), slot(48 * 15)]), 'Chỉ có thể đặt lịch trong 14 ngày tới.', 400);
  await book(ctx);
  await expectError(book(ctx), 'Lần xác minh này đã có lịch gặp.', 409);
});

test('bookings sent at the same time store one meeting', async () => {
  const ctx = await claimed();
  await Promise.allSettled([book(ctx), book(ctx), book(ctx)]);
  expect(await ExpertMeetingModel.countDocuments({ reviewId: ctx.reviewId })).toBe(1);
});

test('request bodies: slot rules and the Google Meet link', () => {
  const body = (slots) => bookExpertMeetingSchema.safeParse({ attempt: 1, question: 'Hỏi', slots: slots.map((s) => s.toISOString()) });
  expect(body([slot(4), slot(2)]).data.slots).toEqual([slot(2), slot(4)]);
  for (const slots of [[slot(2)], [slot(2), slot(2)], [2, 3, 4, 5, 6, 7].map(slot), [slot(2), new Date(slot(3).getTime() + MINUTE)]])
    expect(body(slots).success).toBe(false);
  // A picked free time replaces the offered ones; the two are never mixed.
  const picked = { attempt: 1, question: 'Hỏi', startsAt: slot(2).toISOString() };
  expect(bookExpertMeetingSchema.safeParse(picked).success).toBe(true);
  expect(bookExpertMeetingSchema.safeParse({ ...picked, slots: [slot(4).toISOString(), slot(6).toISOString()] }).success).toBe(false);
  expect(bookExpertMeetingSchema.safeParse({ attempt: 1, question: 'Hỏi' }).success).toBe(false);
  const change = (fields) => updateExpertMeetingSchema.safeParse({ attempt: 1, meetingId: 'a'.repeat(24), ...fields }).success;
  const one = [slot(2).toISOString()];
  expect(change({ action: 'counter', slots: one, link: LINK })).toBe(true);
  expect(change({ action: 'counter', slots: one })).toBe(false);
  expect(change({ action: 'repropose', slots: one })).toBe(false);
  const link = (value) =>
    updateExpertMeetingSchema.safeParse({ attempt: 1, meetingId: 'a'.repeat(24), action: 'change_link', link: value });
  for (const value of [LINK, ' meet.google.com/abc-defg-hij ', `${LINK}?authuser=0`]) expect(link(value).data.link).toBe(LINK);
  for (const value of ['https://meet.google.com/new', 'http://meet.google.com/abc-defg-hij', 'https://meet.google.com.evil.vn/abc-defg-hij', 'https://evil.vn/?https://meet.google.com/abc-defg-hij', 'javascript:alert(1)'])
    expect(link(value).success).toBe(false);
});

test('an expert picks only a proposed time and cannot hold two meetings at once', async () => {
  const first = await claimed();
  const second = await claimed();
  await require('./helpers/experts').ExpertReviewModel.updateOne({ reviewId: second.reviewId }, { $set: { expertId: first.expert._id } });
  second.expert = first.expert;
  await Promise.all([book(first), book(second)]);
  await expectError(act(first, first.expert, 'confirm', { startsAt: slot(3), link: LINK }), 'Vui lòng chọn một trong các giờ đã được đề xuất.', 400);
  await act(first, first.expert, 'confirm', { startsAt: slot(2), link: LINK });
  await expectError(act(second, second.expert, 'confirm', { startsAt: slot(2), link: LINK }), 'Bạn đã có lịch gặp khác vào giờ này. Vui lòng chọn giờ khác.', 409);
  expect(await act(second, second.expert, 'confirm', { startsAt: slot(4), link: LINK })).toMatchObject({ meeting: { status: 'confirmed' } });
});

test('an expert who is busy offers other times; the requester accepts one or answers with new times', async () => {
  const ctx = await claimed();
  await book(ctx);
  await expectError(act(ctx, ctx.requester, 'counter', { slots: [slot(6)], link: LINK }), CHANGED, 409);
  await expectError(act(ctx, ctx.expert, 'counter', { slots: [slot(0)], link: LINK }), 'Giờ gặp đã qua. Vui lòng chọn giờ khác.', 400);
  await act(ctx, ctx.expert, 'counter', { slots: [slot(6), slot(8)], link: LINK });
  expect(await read(ctx, ctx.requester)).toMatchObject({
    meeting: { status: 'countered', slots: [slot(6), slot(8)], link: null }, permissions: { canAnswer: true, canBook: false, canCancel: true },
  });
  expect(await read(ctx, ctx.expert)).toMatchObject({ meeting: { link: LINK }, permissions: { canAnswer: false, canConfirm: false, canCancel: true } });
  // Nobody can settle on a time alone, and the approval still waits.
  await expectError(act(ctx, ctx.expert, 'accept', { startsAt: slot(6) }), CHANGED, 409);
  await confirmAll(ctx);
  await expectError(approveVerification(ctx.expert.id, ctx.review), OPEN, 409);
  await act(ctx, ctx.requester, 'repropose', { slots: [slot(10), slot(12)] });
  expect(await read(ctx, ctx.expert)).toMatchObject({ meeting: { status: 'proposed', slots: [slot(10), slot(12)], link: null }, permissions: { canConfirm: true } });
  await act(ctx, ctx.expert, 'counter', { slots: [slot(14)], link: LINK });
  await expectError(act(ctx, ctx.requester, 'accept', { startsAt: slot(10) }), 'Vui lòng chọn một trong các giờ đã được đề xuất.', 400);
  expect(await act(ctx, ctx.requester, 'accept', { startsAt: slot(14) })).toMatchObject({ meeting: { status: 'confirmed', startsAt: slot(14), link: LINK } });
});

test('offered times never double-book the expert', async () => {
  const first = await claimed();
  const second = await claimed();
  await require('./helpers/experts').ExpertReviewModel.updateOne({ reviewId: second.reviewId }, { $set: { expertId: first.expert._id } });
  second.expert = first.expert;
  await Promise.all([book(first), book(second)]);
  await act(first, first.expert, 'counter', { slots: [slot(6), slot(8)], link: LINK });
  await act(second, second.expert, 'confirm', { startsAt: slot(2), link: LINK });
  await act(first, first.expert, 'cancel', { reason: 'Chọn lại giờ.' });
  await book(first);
  await expectError(act(first, first.expert, 'counter', { slots: [slot(2)], link: LINK }), 'Bạn đã có lịch gặp khác vào giờ này. Vui lòng chọn giờ khác.', 409);
  await act(first, first.expert, 'counter', { slots: [slot(6), slot(8)], link: LINK });
  await ExpertMeetingModel.updateOne({ reviewId: second.reviewId }, { $set: { startsAt: slot(6) } });
  await expectError(act(first, first.requester, 'accept', { startsAt: slot(6) }), 'Chuyên gia vừa có lịch khác vào giờ này. Vui lòng chọn giờ khác.', 409);
  expect(await act(first, first.requester, 'accept', { startsAt: slot(8) })).toMatchObject({ meeting: { status: 'confirmed' } });
});

test('the minutes link findings of this review and can be corrected; the meeting is then used', async () => {
  const ctx = await confirmed();
  const other = await claimed();
  await expectError(act(ctx, ctx.expert, 'record', { minutes: 'Sớm', findingIds: [] }), CHANGED, 409);
  await startedAgo(ctx, 5);
  const [finding] = ctx.findings;
  await expectError(act(ctx, ctx.expert, 'record', { minutes: 'Sai', findingIds: [other.findings[0].id] }), 'Có vấn đề không thuộc kết quả rà soát này. Vui lòng tải lại.', 400);
  await expectError(act(ctx, ctx.requester, 'record', { minutes: 'Tự ghi', findingIds: [] }), CHANGED, 409);
  await act(ctx, ctx.expert, 'record', { minutes: 'Đồng ý giảm phạt.', findingIds: [finding.id] });
  await act(ctx, ctx.expert, 'record', { minutes: 'Đồng ý giảm phạt còn 5%.', findingIds: [finding.id] });
  for (const user of [ctx.requester, ctx.expert])
    expect(await read(ctx, user)).toMatchObject({
      meeting: { status: 'held', link: null, minutes: 'Đồng ý giảm phạt còn 5%.', findings: [{ id: finding.id, title: finding.title }] },
      permissions: { canBook: false, canJoin: false, canCancel: false },
    });
  await expectError(book(ctx), 'Lần xác minh này đã có lịch gặp.', 409);
  expect((await ExpertMeetingModel.collection.findOne({ reviewId: ctx.reviewId })).minutes).toMatch(/^enc:v1:/);
});

test('declined, cancelled and missed meetings can be booked again', async () => {
  const ctx = await claimed();
  await book(ctx);
  await act(ctx, ctx.expert, 'decline', { reason: 'Tuần này tôi kín lịch.' });
  expect(await read(ctx, ctx.requester)).toMatchObject({
    meeting: { status: 'declined', closeReason: 'Tuần này tôi kín lịch.', closedBy: 'expert' }, permissions: { canBook: true },
  });
  await book(ctx);
  await act(ctx, ctx.expert, 'confirm', { startsAt: slot(2), link: LINK });
  await expectError(act(ctx, ctx.expert, 'cancel'), 'Vui lòng cho người gửi biết lý do hủy lịch.', 400);
  expect(await act(ctx, ctx.requester, 'cancel')).toMatchObject({ meeting: { status: 'cancelled', closedBy: 'requester' } });
  await book(ctx);
  await act(ctx, ctx.expert, 'confirm', { startsAt: slot(2), link: LINK });
  const { meeting } = await read(ctx, ctx.expert);
  const move = (minutes) => ExpertMeetingModel.updateOne({ _id: meeting.id }, { $set: { startsAt: new Date(Date.now() - minutes * MINUTE) } });
  await move(5);
  await expectError(act(ctx, ctx.expert, 'no_show'), CHANGED, 409);
  await expectError(act(ctx, ctx.requester, 'cancel'), CHANGED, 409);
  await move(11);
  await act(ctx, ctx.expert, 'no_show');
  expect(await read(ctx, ctx.requester)).toMatchObject({ meeting: { status: 'no_show' }, permissions: { canBook: true } });
});

test('an offer nobody answered in time expires: it can be booked again and no longer holds up the approval', async () => {
  const ctx = await claimed();
  await confirmAll(ctx);
  const pass = (...minutes) => ExpertMeetingModel.updateOne({ reviewId: ctx.reviewId }, { $set: { slots: minutes.map((m) => new Date(Date.now() - m * MINUTE)) } });
  await book(ctx);
  await pass(60, -30);
  expect(await read(ctx, ctx.expert)).toMatchObject({ meeting: { status: 'proposed' }, permissions: { canConfirm: true } });
  await expectError(approveVerification(ctx.expert.id, ctx.review), OPEN, 409);
  await pass(60, 1);
  const { meeting } = await read(ctx, ctx.expert);
  expect(await read(ctx, ctx.requester)).toMatchObject({ meeting: { status: 'expired', closedBy: 'expert' }, permissions: { canBook: true, canCancel: false } });
  expect(Object.values((await read(ctx, ctx.expert)).permissions).some(Boolean)).toBe(false);
  await expectError(meetings.updateExpertMeeting(actorOf(ctx.expert), ctx.review, { attempt: 1, meetingId: meeting.id, action: 'decline', reason: 'Muộn' }), CHANGED, 409);

  await book(ctx);
  expect(await read(ctx, ctx.expert)).toMatchObject({ meeting: { status: 'proposed' }, permissions: { canConfirm: true } });
  await act(ctx, ctx.expert, 'counter', { slots: [slot(6)], link: LINK });
  await expectError(approveVerification(ctx.expert.id, ctx.review), OPEN, 409);
  await ExpertMeetingModel.updateMany({ reviewId: ctx.reviewId }, { $set: { slots: [new Date(Date.now() - MINUTE)] } });
  for (const user of [ctx.requester, ctx.expert])
    expect(await read(ctx, user)).toMatchObject({ meeting: { status: 'expired', closedBy: 'requester', link: null } });
  await approveVerification(ctx.expert.id, ctx.review);
});

test('approval waits for an open meeting; returning the request calls it off', async () => {
  const ctx = await claimed();
  await confirmAll(ctx);
  await book(ctx);
  await expectError(approveVerification(ctx.expert.id, ctx.review), OPEN, 409);
  await act(ctx, ctx.expert, 'confirm', { startsAt: slot(2), link: LINK });
  await expectError(approveVerification(ctx.expert.id, ctx.review), OPEN, 409);
  await startedAgo(ctx, 5);
  await act(ctx, ctx.expert, 'record', { minutes: 'Đã trao đổi.', findingIds: [] });
  await approveVerification(ctx.expert.id, ctx.review);
  // Read-only afterwards, still readable by both sides.
  const after = await read(ctx, ctx.expert);
  expect(after).toMatchObject({ status: 'approved', meeting: { minutes: 'Đã trao đổi.' } });
  expect(Object.values(after.permissions).some(Boolean)).toBe(false);

  const returned = await confirmed(slot(6));
  await returnVerification(returned.expert.id, returned.review, 'Thiếu phụ lục.');
  expect(await read(returned, returned.requester)).toMatchObject({
    meeting: { status: 'cancelled', closeReason: 'Chuyên gia đã trả lại yêu cầu xác minh.' }, permissions: { canBook: false },
  });
  // The next attempt starts without a meeting.
  await request(returned);
  await startVerification((await expert()).id, returned.review);
  expect(await read(returned, returned.requester)).toMatchObject({ attempt: 2, meeting: null, permissions: { canBook: true } });
});

test('HTTP: roles, validation and no caching; deleting the contract deletes its meetings', async () => {
  const ctx = await claimed();
  const url = `/reviews/${ctx.review}/verification/meeting`;
  const body = { attempt: 1, question: 'Hỏi về điều 5', slots: [slot(2), slot(4)] };
  expect((await http(app).get(url)).status).toBe(401);
  expect((await http(app).post(url).set('Authorization', bearer(ctx.expert)).send(body)).status).toBe(403);
  expect((await http(app).post(url).set('Authorization', bearer(ctx.requester)).send({ ...body, expertId: ctx.expert.id })).status).toBe(400);
  const booked = await http(app).post(url).set('Authorization', bearer(ctx.requester)).send(body);
  expect(booked.status).toBe(201);
  expect(booked.headers['cache-control']).toContain('no-store');
  const change = { attempt: 1, meetingId: booked.body.data.meeting.id, action: 'confirm', startsAt: slot(2), link: LINK };
  expect((await http(app).patch(url).set('Authorization', bearer(ctx.requester)).send(change)).status).toBe(409);
  expect((await http(app).patch(url).set('Authorization', bearer(ctx.expert)).send({ ...change, link: 'https://evil.vn' })).status).toBe(400);
  expect((await http(app).patch(url).set('Authorization', bearer(ctx.expert)).send(change)).status).toBe(200);
  await returnVerification(ctx.expert.id, ctx.review, 'Trả lại.');
  await deleteContract(ctx.space.id, String(ctx.contract._id));
  expect(await ExpertMeetingModel.countDocuments({ reviewId: ctx.reviewId })).toBe(0);
});
