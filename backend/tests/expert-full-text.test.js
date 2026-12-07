// Unit test cases for EXP-14 getExpertFullText (UTCID01–UTCID06 in the test-case sheet).
const {
  start, stop, claimed, expert, expectError, TEXT, getExpertFullText, shareVerificationOriginal, approveVerification, confirmAll,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const NOT_SHARED = 'Bản đầy đủ chưa được chia sẻ cho lần xác minh này.';
const fullText = (ctx, attempt = 1, expertId = ctx.expert.id) => getExpertFullText(expertId, ctx.review, attempt);

test('UTCID01: when the requester shared the contract the expert reads the full text unmasked', async () => {
  const ctx = await claimed({ shareOriginalFile: true });
  const { text } = await fullText(ctx);
  expect(text).toBe(TEXT);
  expect(text).toContain('Nguyễn Văn An');
});

test('UTCID02: without sharing the full text is not given', async () => {
  const ctx = await claimed();
  await expectError(fullText(ctx), NOT_SHARED, 404);
});

test('UTCID03: sharing during the verification gives access from then on', async () => {
  const ctx = await claimed();
  await shareVerificationOriginal(ctx.space.id, ctx.requester.id, ctx.review, 1);
  await expect(fullText(ctx)).resolves.toEqual({ text: TEXT });
});

test('UTCID04: another expert cannot read the shared text', async () => {
  const ctx = await claimed({ shareOriginalFile: true });
  await expectError(fullText(ctx, 1, (await expert()).id), NOT_SHARED, 404);
});

test('UTCID05: an attempt other than the current one gives no access', async () => {
  const ctx = await claimed({ shareOriginalFile: true });
  await expectError(fullText(ctx, 2), NOT_SHARED, 404);
});

test('UTCID06: after approval the full text is no longer given', async () => {
  const ctx = await claimed({ shareOriginalFile: true });
  await confirmAll(ctx);
  await approveVerification(ctx.expert.id, ctx.review);
  await expectError(fullText(ctx), NOT_SHARED, 404);
});
