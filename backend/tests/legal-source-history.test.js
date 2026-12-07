// Unit test cases for LEG-09 listLegalSourceHistory (UTCID01–UTCID05 in the test-case sheet).
const {
  start, stop, manager, created, updateLegalSource, deleteLegalSource, listLegalSourceHistory, expectError, missingId, AuditEventModel,
} = require('./helpers/legal');

beforeAll(start);
afterAll(stop);
const history = (source, query = {}) => listLegalSourceHistory(String(source._id), { page: 1, limit: 20, ...query });

test('UTCID01: events are listed newest first with the actor', async () => {
  const { actor, user } = await manager();
  const source = await created(actor);
  await updateLegalSource(String(source._id), actor, { title: 'Tên mới' });
  await AuditEventModel.updateOne({ 'target.id': String(source._id), action: 'legal_source.create' }, { $set: { createdAt: new Date(Date.now() - 60_000) } }, { timestamps: false });
  const result = await history(source);
  expect(result.total).toBe(2);
  expect(result.items.map((item) => item.action)).toEqual(['updated', 'created']);
  expect(result.items[0]).toMatchObject({ actor: { id: user.id, name: 'Quản lý Pháp lý' }, actorRole: 'manager', title: 'Tên mới' });
});

test('UTCID02: events can be filtered by action', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await updateLegalSource(String(source._id), actor, { status: 'amended' });
  const result = await history(source, { action: 'status_changed' });
  expect(result).toMatchObject({ total: 1, items: [{ action: 'status_changed' }] });
});

test('UTCID03: events are split into pages', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  for (const title of ['Tên 1', 'Tên 2', 'Tên 3']) await updateLegalSource(String(source._id), actor, { title });
  const page = await history(source, { page: 2, limit: 3 });
  expect(page.total).toBe(4);
  expect(page.items).toHaveLength(1);
});

test('UTCID04: the history of a deleted source is still available', async () => {
  const { actor } = await manager();
  const source = await created(actor);
  await deleteLegalSource(String(source._id), actor);
  expect((await history(source)).items.map((item) => item.action)).toContain('deleted');
});

test('UTCID05: an unknown source is not found', async () => {
  await expectError(listLegalSourceHistory(missingId(), { page: 1, limit: 20 }), 'Không tìm thấy văn bản pháp luật.', 404);
});
