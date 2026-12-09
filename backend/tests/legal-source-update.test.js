// Unit test cases for LEG-08 updateLegalSource (UTCID01–UTCID09 in the test-case sheet).
const {
  start, stop, manager, created, updateLegalSource, expectError, missingId, eventsOf, LegalSourceModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const update = (actor, source, input) => updateLegalSource(String(source._id), actor, input);
const DAY = 24 * 60 * 60 * 1000;

test('UTCID01: metadata changes are saved and recorded with their old and new values', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const result = await update(actor, source, { title: 'Luật Thử nghiệm 2026', signer: 'Chủ tịch Quốc hội' });
  expect(result).toMatchObject({ title: 'Luật Thử nghiệm 2026', signer: 'Chủ tịch Quốc hội' });
  expect((await eventsOf(source._id)).at(-1)).toMatchObject({
    action: 'updated', title: 'Luật Thử nghiệm 2026',
    details: { changes: { title: { from: 'Luật Thử nghiệm', to: 'Luật Thử nghiệm 2026' }, signer: { from: null, to: 'Chủ tịch Quốc hội' } } },
  });
});

test('UTCID02: a change of status is recorded as a status change', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await update(actor, source, { status: 'repealed' });
  expect((await eventsOf(source._id)).at(-1)).toMatchObject({ action: 'status_changed', details: { changes: { status: { from: 'in_force', to: 'repealed' } } } });
});

test('UTCID03: a field set to null is removed', async () => {
  const { actor } = await manager();
  const source = await created(actor, { input: { gazette: 'Công báo số 99' } });
  await update(actor, source, { gazette: null });
  expect((await LegalSourceModel.findById(source._id).lean()).gazette).toBeUndefined();
});

test('UTCID04: saving the same values changes nothing and records nothing', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const before = await eventsOf(source._id);
  await update(actor, source, { title: source.title });
  expect(await eventsOf(source._id)).toHaveLength(before.length);
});

test('UTCID05: an expiry date not after the effective date is rejected', async () => {
  const { actor } = await manager();
  const source = await created(actor, { input: { effectiveDate: new Date('2026-01-01') } });
  await expectError(update(actor, source, { expiryDate: new Date('2026-01-01') }), 'Ngày hết hiệu lực phải sau ngày có hiệu lực.', 400);
  await expect(update(actor, source, { expiryDate: new Date(new Date('2026-01-01').getTime() + DAY) })).resolves.toMatchObject({ code: source.code });
});

test('UTCID06: amended documents can only be listed for a consolidated text', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await expectError(update(actor, source, { consolidatedThrough: ['10/2027/QH15'] }), 'consolidatedThrough requires textKind "consolidated"', 400);
  await expect(update(actor, source, { textKind: 'consolidated', consolidatedThrough: ['10/2027/QH15'] })).resolves.toMatchObject({ consolidatedThrough: ['10/2027/QH15'] });
});

test('UTCID07: a new expected article count recomputes the coverage', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  const result = await update(actor, source, { expectedArticleCount: 10 });
  expect(result.coverage).toMatchObject({ articleCount: 3, expectedArticleCount: 10, complete: false });
});

test('UTCID08: an unknown source is not found', async () => {
  const { actor } = await manager();
  await expectError(updateLegalSource(missingId(), actor, { title: 'Không có' }), 'Không tìm thấy văn bản pháp luật.', 404);
});

test('UTCID09: the contract types can be changed or cleared; an unknown type is rejected and nothing changes', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await update(actor, source, { contractTypes: ['sales'] });
  expect((await LegalSourceModel.findById(source._id).lean()).contractTypes).toEqual(['sales']);
  await expectError(update(actor, source, { contractTypes: ['zz_unknown'] }), 'Loại hợp đồng không hợp lệ: zz_unknown.', 400);
  expect((await LegalSourceModel.findById(source._id).lean()).contractTypes).toEqual(['sales']);
  await update(actor, source, { contractTypes: null });
  expect((await LegalSourceModel.findById(source._id).lean()).contractTypes).toBeUndefined();
});
