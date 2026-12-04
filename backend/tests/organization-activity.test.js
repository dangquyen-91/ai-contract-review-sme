// The Owner of an organization reads who did what in it: contracts, reviews, drafts, members and payments.
const h = require('./helpers/contracts');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { recordAudit } = require('../dist/services/audit/audit.service');
const { recordActivity, listOrganizationActivity } = require('../dist/services/audit/activity.service');

beforeAll(h.start);
afterAll(h.stop);
const activity = (space, user = space.owner, query = '') => h.call('get', `/organizations/${space.id}/activity${query}`, user);
const actions = (response) => response.body.data.map((item) => item.action);

test('a Staff upload and delete appear in the Owner activity log with who did it and on which contract', async () => {
  const space = await h.business('Công ty Nhật Ký Hoạt Động');
  const staff = await h.account('staff', space.company._id, { name: 'Lê Nhân Viên' });
  const uploaded = await h.upload(space, { user: staff, buffer: Buffer.from('%PDF-1.4 activity') });
  expect(uploaded.status).toBe(202);
  const contractId = uploaded.body.data._id ?? uploaded.body.data.id;
  expect((await h.call('delete', `/contracts/${contractId}`, staff)).status).toBe(204);
  const response = await activity(space);
  expect(response.status).toBe(200);
  expect(actions(response)).toEqual(['contract.delete', 'contract.upload']);
  expect(response.body.data[1]).toMatchObject({
    actor: { id: staff.id, role: 'staff', name: 'Lê Nhân Viên', email: staff.email },
    target: { type: 'contract', id: contractId, label: uploaded.body.data.title },
    organization: { id: space.id, type: 'organization' },
  });
  expect(response.body.data[0].target.label).toBe(uploaded.body.data.title);
});

test('personal workspaces are not logged', async () => {
  const space = await h.personal();
  await h.upload(space, { buffer: Buffer.from('%PDF-1.4 personal activity') });
  expect(await AuditEventModel.countDocuments({ orgId: space.id })).toBe(0);
});

test('only the organization Owner reads the log', async () => {
  const space = await h.business();
  const staff = await h.account('staff', space.company._id);
  const other = await h.business('Công ty Khác');
  expect((await activity(space, staff)).status).toBe(403);
  expect((await activity(space, other.owner)).status).toBe(403);
  await expect(listOrganizationActivity(other.owner.id, space.id, 1, 20)).rejects.toMatchObject({ message: 'Chỉ chủ tổ chức được xem nhật ký hoạt động.', statusCode: 403 });
});

test('the log keeps to the organization: other organizations and LawScan operations stay out, and LawScan staff are not named', async () => {
  const space = await h.business();
  const other = await h.business('Công ty Bên Ngoài');
  const member = { sub: space.owner.id, role: 'owner', orgId: space.id };
  await recordActivity(member, 'draft.export', { type: 'draft', id: 'd1', label: 'Hợp đồng dịch vụ' }, { format: 'docx' });
  await recordActivity({ sub: other.owner.id, role: 'owner', orgId: other.id }, 'draft.export', { type: 'draft', id: 'd2' });
  await recordAudit({ action: 'ai_job.cancel', actor: { id: space.owner.id, role: 'administrator' }, orgId: space.id, target: { type: 'review' } });
  await recordAudit({ action: 'payment.invoice_issued', actor: { id: space.owner.id, role: 'manager' }, orgId: space.id, target: { type: 'payment', id: '9' } });
  const response = await activity(space);
  expect(actions(response)).toEqual(['payment.invoice_issued', 'draft.export']);
  expect(response.body.data[0].actor).toEqual({ id: null, role: 'manager', name: 'LawScan', email: null });
  expect(response.body.data[1].changes).toEqual({ format: 'docx' });
});

test('the log can be narrowed to one kind of activity; kinds outside the organization are refused', async () => {
  const space = await h.business();
  const member = { sub: space.owner.id, role: 'owner', orgId: space.id };
  await recordActivity(member, 'draft.create', { type: 'draft', id: 'a' });
  await recordActivity(member, 'review.start', { type: 'contract', id: 'b' });
  expect(actions(await activity(space, space.owner, '?group=review'))).toEqual(['review.start']);
  expect((await activity(space, space.owner, '?group=ai_job')).status).toBe(400);
});
