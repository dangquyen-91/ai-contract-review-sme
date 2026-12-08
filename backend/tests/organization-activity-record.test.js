// Unit test cases for ORG-06 recordActivity (UTCID01–UTCID07 in the test-case sheet).
const h = require('./helpers/contracts');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { recordActivity } = require('../dist/services/audit/activity.service');

beforeAll(h.start);
afterAll(h.stop);
const eventsOf = (space) => AuditEventModel.find({ orgId: space.id }).sort({ createdAt: 1 }).lean();
const memberOf = (space, user, role) => ({ sub: user.id, role, orgId: space.id });

test('UTCID01: a Staff upload is recorded with who uploaded it and the contract title', async () => {
  const space = await h.business('Công ty Ghi Nhật Ký');
  const staff = await h.account('staff', space.company._id, { name: 'Lê Nhân Viên' });
  const uploaded = await h.upload(space, { user: staff, buffer: Buffer.from('%PDF-1.4 record activity') });
  expect(uploaded.status).toBe(202);
  const [event] = await eventsOf(space);
  expect(event).toMatchObject({
    action: 'contract.upload', actorRole: 'staff',
    target: { type: 'contract', id: String(uploaded.body.data._id ?? uploaded.body.data.id), label: uploaded.body.data.title },
  });
  expect(String(event.actorId)).toBe(staff.id);
});

test('UTCID02: deleting a contract is recorded with the title it had', async () => {
  const space = await h.business();
  const uploaded = await h.upload(space, { buffer: Buffer.from('%PDF-1.4 record delete') });
  const id = uploaded.body.data._id ?? uploaded.body.data.id;
  expect((await h.call('delete', `/contracts/${id}`, space.owner)).status).toBe(204);
  const events = await eventsOf(space);
  expect(events.map((event) => event.action)).toEqual(['contract.upload', 'contract.delete']);
  expect(events[1]).toMatchObject({ actorRole: 'owner', target: { id: String(id), label: uploaded.body.data.title } });
});

test('UTCID03: an action of the Owner is recorded with what changed', async () => {
  const space = await h.business();
  await recordActivity(memberOf(space, space.owner, 'owner'), 'draft.export', { type: 'draft', id: 'd1', label: 'Hợp đồng dịch vụ' }, { format: 'docx' });
  const [event] = await eventsOf(space);
  expect(event).toMatchObject({ action: 'draft.export', actorRole: 'owner', target: { type: 'draft', label: 'Hợp đồng dịch vụ' }, changes: { format: 'docx' } });
});

test('UTCID04: a target without a title is recorded without a label', async () => {
  const space = await h.business();
  await recordActivity(memberOf(space, space.owner, 'owner'), 'review.cancel', { type: 'contract', id: null, label: null });
  expect((await eventsOf(space))[0].target).toMatchObject({ type: 'contract', label: null });
});

test('UTCID05: a personal workspace is not recorded', async () => {
  const space = await h.personal();
  await h.upload(space, { buffer: Buffer.from('%PDF-1.4 personal record') });
  await recordActivity({ sub: space.owner.id, role: 'user', orgId: null }, 'draft.create', { type: 'draft', id: 'p1' });
  expect(await AuditEventModel.countDocuments({ actorId: space.owner._id })).toBe(0);
});

test('UTCID06: a platform role or a missing member is not recorded as organization activity', async () => {
  const space = await h.business();
  await recordActivity(memberOf(space, space.owner, 'expert'), 'verification.request', { type: 'contract', id: 'c1' });
  await recordActivity(undefined, 'draft.create', { type: 'draft', id: 'c2' });
  expect(await eventsOf(space)).toEqual([]);
});

test('UTCID07: an upload rejected before it is stored records nothing', async () => {
  const space = await h.business();
  const rejected = await h.upload(space, { buffer: Buffer.from('not a contract file'), name: 'ghi-chu.txt', type: 'text/plain' });
  expect(rejected.status).toBeGreaterThanOrEqual(400);
  expect(await eventsOf(space)).toEqual([]);
});
