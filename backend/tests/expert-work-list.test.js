// Unit test cases for EXP-11 listExpertWork (UTCID01–UTCID09 in the test-case sheet).
const {
  start, stop, claimed, expert, request, startVerification, approveVerification, returnVerification, confirmAll,
  ContractModel, ExpertReviewModel,
} = require('./helpers/experts');
const { listExpertWork } = require('../dist/services/review/expertWork.service');

beforeAll(start);
afterAll(stop);
const DAY = 24 * 60 * 60 * 1000;
const query = (fields = {}) => ({ status: 'all', page: 1, limit: 10, ...fields });
/** Claims a new review as `owner` (an expert) and moves it to `status`. */
async function work(owner, status = 'in_progress', { title, note = 'Ghi chú của chuyên gia.', type } = {}) {
  const ctx = await claimed();
  await ExpertReviewModel.updateOne({ reviewId: ctx.reviewId }, { $set: { expertId: owner._id } });
  ctx.expert = owner;
  if (title || type) await ContractModel.updateOne({ _id: ctx.contract._id }, { $set: { ...(title ? { title } : {}), ...(type ? { type } : {}) } });
  if (status === 'approved') {
    await confirmAll(ctx);
    await approveVerification(owner.id, ctx.review, note);
  }
  if (status === 'returned') await returnVerification(owner.id, ctx.review, note);
  return ctx;
}
const reviewsOf = (result) => result.items.map((item) => String(item.reviewId));

test('UTCID01: the expert\'s work is listed newest first with the requester and the attempt', async () => {
  const owner = await expert();
  const older = await work(owner, 'approved');
  const newer = await work(owner);
  await ExpertReviewModel.updateOne({ reviewId: older.reviewId }, { $set: { assignedAt: new Date(Date.now() - DAY) } });
  const result = await listExpertWork(owner.id, query());
  expect(reviewsOf(result)).toEqual([newer.review, older.review]);
  expect(result.items[0]).toMatchObject({ status: 'in_progress', attempt: 1, title: 'Hợp đồng lao động', requestedBy: { name: newer.requester.name }, available: true });
  expect(result).toMatchObject({ total: 2, page: 1, pages: 1 });
});

test('UTCID02: the list can be filtered by status', async () => {
  const owner = await expert();
  await work(owner);
  const returned = await work(owner, 'returned');
  expect(reviewsOf(await listExpertWork(owner.id, query({ status: 'returned' })))).toEqual([returned.review]);
});

test('UTCID03: the list can be searched by title and filtered by contract type', async () => {
  const owner = await expert();
  const lease = await work(owner, 'in_progress', { title: 'Hợp đồng thuê kho Bình Dương', type: 'office_lease' });
  await work(owner);
  expect(reviewsOf(await listExpertWork(owner.id, query({ search: 'kho bình' })))).toEqual([lease.review]);
  expect(reviewsOf(await listExpertWork(owner.id, query({ type: 'office_lease' })))).toEqual([lease.review]);
});

test('UTCID04: the list can be filtered by the date the work was claimed', async () => {
  const owner = await expert();
  await work(owner);
  const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() + 7 * 60 * 60 * 1000 - DAY).toISOString().slice(0, 10);
  expect((await listExpertWork(owner.id, query({ from: today, to: today }))).total).toBe(1);
  expect((await listExpertWork(owner.id, query({ to: yesterday }))).total).toBe(0);
});

test('UTCID05: the list is split into pages', async () => {
  const owner = await expert();
  for (let i = 0; i < 3; i++) await work(owner);
  const page = await listExpertWork(owner.id, query({ page: 2, limit: 2 }));
  expect(page).toMatchObject({ total: 3, page: 2, limit: 2, pages: 2 });
  expect(page.items).toHaveLength(1);
});

test('UTCID06: a decision note longer than 240 characters is previewed cut and masked', async () => {
  const owner = await expert();
  await work(owner, 'returned', { note: `Ông Nguyễn Văn An ${'x'.repeat(300)}` });
  const [item] = (await listExpertWork(owner.id, query())).items;
  expect(item.decisionPreview.startsWith('Ông Cá nhân 1 ')).toBe(true);
  expect(Array.from(item.decisionPreview)).toHaveLength(241);
  expect(item.decisionPreview.endsWith('…')).toBe(true);
});

test('UTCID07: a returned request reviewed again lists both attempts', async () => {
  const owner = await expert();
  const ctx = await work(owner, 'returned', { note: 'Lần 1 thiếu phụ lục.' });
  await request(ctx);
  await startVerification(owner.id, ctx.review);
  const { items } = await listExpertWork(owner.id, query());
  expect(items.map((item) => [item.attempt, item.status, item.historical])).toEqual([[2, 'in_progress', false], [1, 'returned', true]]);
  expect(items[1].decisionPreview).toBe('Lần 1 thiếu phụ lục.');
});

test('UTCID08: finished work on a deleted contract keeps its archived title and is marked unavailable', async () => {
  const owner = await expert();
  const ctx = await work(owner, 'approved');
  await ContractModel.deleteOne({ _id: ctx.contract._id });
  const [item] = (await listExpertWork(owner.id, query())).items;
  expect(item).toMatchObject({ title: 'Hợp đồng lao động', available: false });
});

test('UTCID09: work of other experts is not listed', async () => {
  const owner = await expert();
  await work(await expert());
  expect(await listExpertWork(owner.id, query())).toMatchObject({ items: [], total: 0, pages: 1 });
});
