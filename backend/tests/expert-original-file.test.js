// Unit test cases for EXP-15 getExpertOriginalFile (UTCID01–UTCID05 in the test-case sheet).
// File storage is an in-memory fake that returns "stored file".
const {
  start, stop, claimed, expert, expectError, storage, getExpertOriginalFile, returnVerification, ContractVersionModel,
} = require('./helpers/experts');

beforeAll(start);
afterAll(stop);
const NOT_SHARED = 'Bản đầy đủ chưa được chia sẻ cho lần xác minh này.';
const original = (ctx, expertId = ctx.expert.id) => getExpertOriginalFile(expertId, ctx.review, 1);

test('UTCID01: the shared original file is downloaded with its type and name', async () => {
  const ctx = await claimed({ shareOriginalFile: true });
  const file = await original(ctx);
  expect(file).toMatchObject({ mimeType: 'application/pdf', fileName: 'hop-dong.pdf' });
  expect(file.buffer.toString()).toBe('stored file');
  expect(storage.downloadContractFile).toHaveBeenCalledWith(expect.objectContaining({ key: `contracts/${ctx.space.id}/hop-dong.pdf`, deliveryType: 'private' }));
});

test('UTCID02: without sharing the file is not given', async () => {
  const ctx = await claimed();
  await expectError(original(ctx), NOT_SHARED, 404);
  expect(storage.downloadContractFile).not.toHaveBeenCalled();
});

test('UTCID03: a version without a stored file has no original to give', async () => {
  const ctx = await claimed({ shareOriginalFile: true });
  await ContractVersionModel.updateOne({ _id: ctx.version._id }, { $unset: { fileKey: '' } });
  await expectError(original(ctx), 'Không tìm thấy file gốc của phiên bản đã rà soát.', 404);
});

test('UTCID04: another expert cannot download the file', async () => {
  const ctx = await claimed({ shareOriginalFile: true });
  await expectError(original(ctx, (await expert()).id), NOT_SHARED, 404);
});

test('UTCID05: after the request is returned the file is no longer given', async () => {
  const ctx = await claimed({ shareOriginalFile: true });
  await returnVerification(ctx.expert.id, ctx.review, 'Thiếu phụ lục.');
  await expectError(original(ctx), NOT_SHARED, 404);
});
