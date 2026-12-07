// Unit test cases for EXP-03 listVerificationQueue (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, requested, claimed, expert, ContractModel, ExpertReviewModel,
  listVerificationQueue, approveVerification, confirmAll,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const reviewsIn = (queue) => queue.map((item) => String(item.reviewId));

test('UTCID01: waiting requests are listed oldest first for every expert', async () => {
  const first = await requested();
  const second = await requested();
  await ExpertReviewModel.updateOne({ reviewId: first.reviewId }, { $set: { requestedAt: new Date(Date.now() - 60_000) } });
  const queue = reviewsIn(await listVerificationQueue((await expert()).id, 'requested'));
  expect(queue.indexOf(first.review)).toBeGreaterThanOrEqual(0);
  expect(queue.indexOf(first.review)).toBeLessThan(queue.indexOf(second.review));
});

test('UTCID02: the in-progress list shows only the requests the expert claimed', async () => {
  const mine = await claimed();
  const theirs = await claimed();
  const queue = await listVerificationQueue(mine.expert.id, 'in_progress');
  expect(reviewsIn(queue)).toEqual([mine.review]);
  expect(queue[0]).toMatchObject({ status: 'in_progress', requestedBy: { name: mine.requester.name } });
  expect(reviewsIn(queue)).not.toContain(theirs.review);
});

test('UTCID03: by default waiting and own requests are listed, but not finished ones or other experts\' work', async () => {
  const waiting = await requested();
  const mine = await claimed();
  const theirs = await claimed();
  const done = await claimed();
  done.expert = mine.expert;
  await ExpertReviewModel.updateOne({ reviewId: done.reviewId }, { $set: { expertId: mine.expert._id } });
  await confirmAll(done);
  await approveVerification(mine.expert.id, done.review);
  const queue = reviewsIn(await listVerificationQueue(mine.expert.id));
  expect(queue).toEqual(expect.arrayContaining([waiting.review, mine.review]));
  expect(queue).not.toContain(theirs.review);
  expect(queue).not.toContain(done.review);
});

test('UTCID04: personal data in the contract title and the request note is masked', async () => {
  const ctx = await requested({ note: 'Nguyễn Văn An cần biết có bị cho nghỉ không báo trước không.' });
  await ContractModel.updateOne({ _id: ctx.contract._id }, { $set: { title: 'HĐLĐ Nguyễn Văn An' } });
  const item = (await listVerificationQueue(ctx.expert.id, 'requested')).find((entry) => String(entry.reviewId) === ctx.review);
  expect(item.contractId.title).toBe('HĐLĐ Cá nhân 1');
  expect(item.requestNote).toBe('Cá nhân 1 cần biết có bị cho nghỉ không báo trước không.');
});

test('UTCID05: a request whose contract was deleted is listed without its note', async () => {
  const ctx = await requested({ note: 'Ghi chú riêng' });
  await ContractModel.deleteOne({ _id: ctx.contract._id });
  const item = (await listVerificationQueue(ctx.expert.id, 'requested')).find((entry) => String(entry.reviewId) === ctx.review);
  expect(item).toMatchObject({ contractId: null, requestNote: undefined });
});

test('UTCID06: an expert without claimed requests has an empty in-progress list', async () => {
  expect(await listVerificationQueue((await expert()).id, 'in_progress')).toEqual([]);
});
