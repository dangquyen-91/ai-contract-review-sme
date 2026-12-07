// Unit test cases for EXP-16 shareVerificationOriginal (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, reviewed, requested, claimed, business, account, expectError, expert, request, sessionOf,
  shareVerificationOriginal, approveVerification, confirmAll,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const CANNOT = 'Không thể chia sẻ file gốc cho yêu cầu xác minh này.';
const share = (ctx, attempt = 1, user = ctx.requester, orgId = ctx.space.id) => shareVerificationOriginal(orgId, user.id, ctx.review, attempt);

test('UTCID01: the requester shares the original while the request is waiting', async () => {
  const ctx = await requested();
  await share(ctx);
  expect((await sessionOf(ctx)).shareOriginalFile).toBe(true);
});

test('UTCID02: the requester shares the original while the expert is working', async () => {
  const ctx = await claimed();
  await share(ctx);
  expect((await sessionOf(ctx)).shareOriginalFile).toBe(true);
});

test('UTCID03: sharing again changes nothing', async () => {
  const ctx = await requested({ shareOriginalFile: true });
  await expect(share(ctx)).resolves.toBeUndefined();
  expect((await sessionOf(ctx)).shareOriginalFile).toBe(true);
});

test('UTCID04: another member of the organization cannot share for the requester', async () => {
  const space = await business();
  const ctx = await reviewed({ space });
  await expert();
  await request(ctx);
  const staff = await account('staff', space.company._id);
  await expectError(share(ctx, 1, staff), CANNOT, 404);
});

test('UTCID05: an attempt other than the current one cannot be shared', async () => {
  const ctx = await requested();
  await expectError(share(ctx, 2), CANNOT, 404);
});

test('UTCID06: a finished verification cannot be shared', async () => {
  const ctx = await claimed();
  await confirmAll(ctx);
  await approveVerification(ctx.expert.id, ctx.review);
  await expectError(share(ctx), CANNOT, 404);
  expect((await sessionOf(ctx)).shareOriginalFile).toBe(false);
});
