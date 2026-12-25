// The expert's schedule: what it offers to requesters, and how picked times are reserved.
const express = require('express');
const http = require('supertest');
const { start, stop, claimed, expert, actorOf, expectError, ExpertReviewModel } = require('./helpers/experts');
const meetings = require('../dist/services/review/expertMeeting.service');
const { getOwnSchedule, saveOwnSchedule } = require('../dist/services/review/expertSchedule.service');
const { ExpertMeetingModel } = require('../dist/models/expertMeeting.model');
const { ExpertScheduleModel } = require('../dist/models/expertSchedule.model');
const { saveExpertScheduleSchema } = require('../dist/validations/expertSchedule.validation');
const { errorHandler } = require('../dist/middlewares/errorHandler');

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LINK = 'https://meet.google.com/abc-defg-hij';
const TAKEN = 'Giờ này không còn trống. Vui lòng chọn giờ khác.';
let app;
beforeAll(async () => {
  await start();
  await Promise.all([ExpertMeetingModel.init(), ExpertScheduleModel.init()]);
  app = express();
  app.use(express.json());
  app.use('/reviews', require('../dist/routes/review.routes').default);
  app.use('/expert-schedule', require('../dist/routes/expertSchedule.routes').default);
  app.use(errorHandler);
});
afterAll(stop);

/** The Vietnamese date `days` from now, and a time on it. */
const date = (days) => new Date(Date.now() + 7 * HOUR + days * DAY).toISOString().slice(0, 10);
const at = (days, time) => new Date(`${date(days)}T${time}:00+07:00`);
const range = (from, to) => ({ from, to });
/** Only the listed dates offer times: `{ 2: [range(...)] }` is the day after tomorrow. */
const onDates = (days) => ({ weekly: [], dates: Object.entries(days).map(([day, ranges]) => ({ date: date(Number(day)), ranges })) });
const free = async (ctx) => (await meetings.listFreeSlots(actorOf(ctx.requester), ctx.review)).slots;
const pick = (ctx, startsAt) => meetings.bookExpertMeeting(actorOf(ctx.requester), ctx.review, { attempt: 1, question: 'Hỏi điều 5', startsAt });
const offer = (ctx, slots) => meetings.bookExpertMeeting(actorOf(ctx.requester), ctx.review, { attempt: 1, question: 'Hỏi điều 5', slots });
const read = (ctx, user) => meetings.getExpertMeeting(actorOf(user), ctx.review);
const act = async (ctx, user, action, fields = {}) =>
  meetings.updateExpertMeeting(actorOf(user), ctx.review, { attempt: 1, meetingId: (await read(ctx, user)).meeting.id, action, ...fields });
/** Two verifications of different requesters, both with the same expert. */
async function sameExpert(schedule) {
  const [first, second] = [await claimed(), await claimed()];
  await ExpertReviewModel.updateOne({ reviewId: second.reviewId }, { $set: { expertId: first.expert._id } });
  second.expert = first.expert;
  if (schedule) await saveOwnSchedule(first.expert.id, schedule);
  return [first, second];
}

test('free times start one hour apart inside the ranges, in Vietnamese time', async () => {
  const ctx = await claimed();
  expect(await meetings.listFreeSlots(actorOf(ctx.requester), ctx.review)).toEqual({ hasSchedule: false, slots: [] });
  await saveOwnSchedule(ctx.expert.id, onDates({ 2: [range('14:30', '16:00'), range('08:00', '11:00')] }));
  expect(await free(ctx)).toEqual([at(2, '08:00'), at(2, '09:00'), at(2, '10:00'), at(2, '14:30')]);
  // A schedule without a time left is still a schedule.
  await saveOwnSchedule(ctx.expert.id, onDates({ 2: [] }));
  expect(await meetings.listFreeSlots(actorOf(ctx.requester), ctx.review)).toEqual({ hasSchedule: true, slots: [] });
});

test('weekly ranges repeat for 14 days and a single date replaces them', async () => {
  const ctx = await claimed();
  const day = new Date(`${date(3)}T00:00:00Z`).getUTCDay();
  const weekly = [{ day, ...range('09:00', '10:00') }];
  await saveOwnSchedule(ctx.expert.id, { weekly, dates: [] });
  expect(await free(ctx)).toEqual([at(3, '09:00'), at(10, '09:00')]);
  await saveOwnSchedule(ctx.expert.id, { weekly, dates: [{ date: date(3), ranges: [] }, { date: date(10), ranges: [range('15:00', '16:00')] }] });
  expect(await free(ctx)).toEqual([at(10, '15:00')]);
});

test('too soon, past and far times are not offered', async () => {
  const ctx = await claimed();
  await saveOwnSchedule(ctx.expert.id, { weekly: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, ...range('00:00', '23:30') })), dates: [] });
  const slots = await free(ctx);
  expect(slots[0].getTime()).toBeGreaterThanOrEqual(Date.now() + HOUR - 5000);
  expect(slots.at(-1).getTime()).toBeLessThanOrEqual(Date.now() + 14 * DAY);
  expect(slots.length).toBeGreaterThan(13 * 23);
});

test('a picked time waits for the expert only, who adds the link', async () => {
  const ctx = await claimed();
  await saveOwnSchedule(ctx.expert.id, onDates({ 2: [range('08:00', '10:00')] }));
  await expectError(pick(ctx, at(2, '08:30')), TAKEN, 409);
  await pick(ctx, at(2, '09:00'));
  expect(await read(ctx, ctx.expert)).toMatchObject({ meeting: { status: 'proposed', fromSchedule: true, slots: [at(2, '09:00')] }, permissions: { canConfirm: true } });
  expect(await act(ctx, ctx.expert, 'confirm', { startsAt: at(2, '09:00'), link: LINK })).toMatchObject({ meeting: { status: 'confirmed', startsAt: at(2, '09:00') } });
});

test('a picked time is gone for others until it is given back', async () => {
  const [first, second] = await sameExpert(onDates({ 2: [range('08:00', '11:00')] }));
  await pick(first, at(2, '09:00'));
  expect(await free(second)).toEqual([at(2, '08:00'), at(2, '10:00')]);
  await expectError(pick(second, at(2, '09:00')), TAKEN, 409);
  await act(first, first.requester, 'cancel');
  expect(await free(second)).toHaveLength(3);
  await pick(second, at(2, '09:00'));
});

test('two requesters picking the same time: one gets it', async () => {
  const [first, second] = await sameExpert(onDates({ 2: [range('08:00', '11:00')] }));
  const results = await Promise.allSettled([pick(first, at(2, '09:00')), pick(second, at(2, '09:00'))]);
  expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(results.find((result) => result.status === 'rejected').reason).toMatchObject({ code: 'MEETING_TIME_TAKEN' });
  expect(await ExpertMeetingModel.countDocuments({ expertId: first.expert._id })).toBe(1);
});

test('times agreed or offered by hand also block the schedule, and the expert cannot give away a picked time', async () => {
  const [first, second] = await sameExpert(onDates({ 2: [range('08:00', '12:00')] }));
  // Times a requester only asked for by hand block nothing.
  await offer(first, [at(2, '08:30'), at(2, '11:00')]);
  expect(await free(second)).toHaveLength(4);
  await pick(second, at(2, '11:00'));
  const busy = 'Bạn đã có lịch gặp khác vào giờ này. Vui lòng chọn giờ khác.';
  await expectError(act(first, first.expert, 'confirm', { startsAt: at(2, '11:00'), link: LINK }), busy, 409);
  await expectError(act(first, first.expert, 'counter', { slots: [at(2, '11:00')], link: LINK }), busy, 409);
  await act(second, second.requester, 'cancel');
  // 08:30 is within an hour of 08:00 and 09:00.
  await act(first, first.expert, 'confirm', { startsAt: at(2, '08:30'), link: LINK });
  expect(await free(second)).toEqual([at(2, '10:00'), at(2, '11:00')]);
  await act(first, first.expert, 'cancel', { reason: 'Bận.' });
  await offer(first, [at(3, '08:00'), at(3, '09:00')]);
  await act(first, first.expert, 'counter', { slots: [at(2, '10:00')], link: LINK });
  expect(await free(second)).toEqual([at(2, '08:00'), at(2, '09:00'), at(2, '11:00')]);
  // Its own offer does not block the requester who is answering it.
  expect(await free(first)).toHaveLength(4);
  expect(await act(first, first.requester, 'pick_free', { startsAt: at(2, '10:00') })).toMatchObject({ meeting: { status: 'proposed', fromSchedule: true, link: null } });
  await act(first, first.expert, 'counter', { slots: [at(4, '10:00')], link: LINK });
  await expectError(act(first, first.requester, 'pick_free', { startsAt: at(4, '10:00') }), TAKEN, 409);
  expect(await act(first, first.requester, 'repropose', { slots: [at(5, '08:00'), at(5, '09:00')] })).toMatchObject({ meeting: { fromSchedule: false } });
});

test('changing the schedule keeps the meetings and marks those outside it', async () => {
  const ctx = await claimed();
  await saveOwnSchedule(ctx.expert.id, onDates({ 2: [range('08:00', '10:00')] }));
  await pick(ctx, at(2, '09:00'));
  expect((await getOwnSchedule(ctx.expert.id)).meetings).toEqual([
    { id: expect.any(String), reviewId: ctx.review, status: 'proposed', startsAt: at(2, '09:00'), inSchedule: true },
  ]);
  const saved = await saveOwnSchedule(ctx.expert.id, onDates({ 2: [] }));
  expect(saved.meetings).toMatchObject([{ inSchedule: false }]);
  expect(await act(ctx, ctx.expert, 'confirm', { startsAt: at(2, '09:00'), link: LINK })).toMatchObject({ meeting: { status: 'confirmed' } });
});

test('a picked time the expert let pass leaves the list of meetings ahead', async () => {
  const ctx = await claimed();
  await saveOwnSchedule(ctx.expert.id, onDates({ 2: [range('08:00', '10:00')] }));
  await pick(ctx, at(2, '09:00'));
  await ExpertMeetingModel.updateOne({ reviewId: ctx.reviewId }, { $set: { slots: [new Date(Date.now() - 60000)] } });
  expect((await getOwnSchedule(ctx.expert.id)).meetings).toEqual([]);
});

test('the schedule is checked and tidied when saved', async () => {
  const ok = (input) => saveExpertScheduleSchema.safeParse({ weekly: [], dates: [], ...input }).success;
  const monday = (from, to) => ({ day: 1, from, to });
  expect(ok({ weekly: [monday('08:00', '10:00'), monday('10:00', '11:00'), { day: 2, from: '09:00', to: '10:00' }] })).toBe(true);
  for (const weekly of [
    [monday('08:00', '11:00'), monday('10:00', '12:00')], [monday('10:00', '08:00')], [monday('08:00', '08:30')],
    [monday('08:15', '10:00')], [monday('8:00', '10:00')], [{ day: 7, from: '08:00', to: '10:00' }],
  ]) expect(ok({ weekly })).toBe(false);
  for (const dates of [
    [{ date: '2026-02-30', ranges: [] }], [{ date: '2026-12-28', ranges: [] }, { date: '2026-12-28', ranges: [] }],
    [{ date: '2026-12-28', ranges: [range('08:00', '11:00'), range('09:00', '10:00')] }],
  ]) expect(ok({ dates })).toBe(false);
  const owner = await expert();
  const saved = await saveOwnSchedule(owner.id, { weekly: [monday('14:00', '16:00'), monday('08:00', '10:00')], dates: [{ date: date(-1), ranges: [] }, { date: date(1), ranges: [] }] });
  expect(saved.weekly.map((item) => item.from)).toEqual(['08:00', '14:00']);
  expect(saved.dates).toEqual([{ date: date(1), ranges: [] }]);
});

test('HTTP: only experts have a schedule; requesters see free times without the reason for gaps', async () => {
  const ctx = await claimed();
  const as = (user) => ({ Authorization: `Bearer ${user.testSession.accessToken}` });
  const body = onDates({ 2: [range('08:00', '10:00')] });
  expect((await http(app).get('/expert-schedule/mine')).status).toBe(401);
  expect((await http(app).put('/expert-schedule/mine').set(as(ctx.requester)).send(body)).status).toBe(403);
  expect((await http(app).put('/expert-schedule/mine').set(as(ctx.expert)).send({ ...body, expertId: ctx.requester.id })).status).toBe(400);
  expect((await http(app).put('/expert-schedule/mine').set(as(ctx.expert)).send(body)).status).toBe(200);
  expect((await http(app).get('/expert-schedule/mine').set(as(ctx.expert))).body.data).toEqual({ ...body, meetings: [] });
  const url = `/reviews/${ctx.review}/verification/meeting`;
  const slots = await http(app).get(`${url}/slots?attempt=1`).set(as(ctx.requester));
  expect(slots.headers['cache-control']).toContain('no-store');
  expect(slots.body.data).toEqual({ hasSchedule: true, slots: [at(2, '08:00').toISOString(), at(2, '09:00').toISOString()] });
  expect((await http(app).get(`${url}/slots`).set(as(ctx.expert))).status).toBe(403);
  const booked = await http(app).post(url).set(as(ctx.requester)).send({ attempt: 1, question: 'Hỏi', startsAt: at(2, '08:00').toISOString() });
  expect(booked.status).toBe(201);
  // Nothing to pick while the request is waiting.
  expect((await http(app).get(`${url}/slots`).set(as(ctx.requester))).body.data).toEqual({ hasSchedule: false, slots: [] });
});
