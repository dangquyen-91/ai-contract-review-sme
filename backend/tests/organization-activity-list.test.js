// Unit test cases for ORG-07 listOrganizationActivity (UTCID01–UTCID10 in the test-case sheet).
const h = require('./helpers/contracts');
const { AuditEventModel } = require('../dist/models/auditEvent.model');
const { recordAudit } = require('../dist/services/audit/audit.service');
const { recordActivity, listOrganizationActivity } = require('../dist/services/audit/activity.service');

beforeAll(h.start);
afterAll(h.stop);
const activity = (space, user = space.owner, query = '') => h.call('get', `/organizations/${space.id}/activity${query}`, user);
const actions = (response) => response.body.data.map((item) => item.action);
const memberOf = (space, user, role = 'owner') => ({ sub: user.id, role, orgId: space.id });
const ONLY_OWNER = 'Chỉ chủ tổ chức được xem nhật ký hoạt động.';

test('UTCID01: the Owner reads what happened, newest first, with who did it, on what, and in which organization', async () => {
  const space = await h.business('Công ty Đọc Nhật Ký');
  const staff = await h.account('staff', space.company._id, { name: 'Lê Nhân Viên' });
  await recordActivity(memberOf(space, staff, 'staff'), 'contract.upload', { type: 'contract', id: 'c1', label: 'Hợp đồng lao động' });
  await recordActivity(memberOf(space, staff, 'staff'), 'review.start', { type: 'contract', id: 'c1', label: 'Hợp đồng lao động' });
  const response = await activity(space);
  expect(response.status).toBe(200);
  expect(actions(response)).toEqual(['review.start', 'contract.upload']);
  expect(response.body.data[1]).toMatchObject({
    actor: { id: staff.id, role: 'staff', name: 'Lê Nhân Viên', email: staff.email },
    target: { type: 'contract', id: 'c1', label: 'Hợp đồng lao động' },
    organization: { id: space.id, type: 'organization' },
  });
});

test('UTCID02: LawScan staff appear as LawScan, without a name or email', async () => {
  const space = await h.business();
  const manager = await h.account('manager');
  await recordAudit({ action: 'payment.invoice_issued', actor: { id: manager.id, role: 'manager' }, orgId: space.id, target: { type: 'payment', id: '9' }, changes: { invoiceNumber: 'C26TAA-1' } });
  const { items } = await listOrganizationActivity(space.owner.id, space.id, 1, 20);
  expect(items[0]).toMatchObject({ action: 'payment.invoice_issued', actor: { id: null, role: 'manager', name: 'LawScan', email: null }, changes: { invoiceNumber: 'C26TAA-1' } });
});

test('UTCID03: other organizations and LawScan operations on this organization stay out of the log', async () => {
  const space = await h.business();
  const other = await h.business('Công ty Bên Ngoài');
  await recordActivity(memberOf(space, space.owner), 'draft.export', { type: 'draft', id: 'd1' }, { format: 'docx' });
  await recordActivity(memberOf(other, other.owner), 'draft.export', { type: 'draft', id: 'd2' });
  await recordAudit({ action: 'ai_job.cancel', actor: { id: space.owner.id, role: 'administrator' }, orgId: space.id, target: { type: 'review' } });
  await recordAudit({ action: 'plan.update', actor: { id: space.owner.id, role: 'manager' }, orgId: space.id, target: { type: 'plan', id: 'business_pro' } });
  expect(actions(await activity(space))).toEqual(['draft.export']);
});

test('UTCID04: the log can be narrowed to one kind of activity', async () => {
  const space = await h.business();
  await recordActivity(memberOf(space, space.owner), 'draft.create', { type: 'draft', id: 'a' });
  await recordActivity(memberOf(space, space.owner), 'review.start', { type: 'contract', id: 'b' });
  expect(actions(await activity(space, space.owner, '?group=review'))).toEqual(['review.start']);
  expect(actions(await activity(space, space.owner, '?group=draft'))).toEqual(['draft.create']);
});

test('UTCID05: the search matches the target title', async () => {
  const space = await h.business();
  await recordActivity(memberOf(space, space.owner), 'contract.upload', { type: 'contract', id: 'a', label: 'Hợp đồng thuê kho' });
  await recordActivity(memberOf(space, space.owner), 'contract.upload', { type: 'contract', id: 'b', label: 'Hợp đồng mua bán' });
  const response = await activity(space, space.owner, `?search=${encodeURIComponent('thuê kho')}`);
  expect(response.body.data.map((item) => item.target.label)).toEqual(['Hợp đồng thuê kho']);
});

test('UTCID06: the log is split into pages and the total counts every event', async () => {
  const space = await h.business();
  for (const id of ['1', '2', '3']) await recordActivity(memberOf(space, space.owner), 'draft.create', { type: 'draft', id });
  const { items, total } = await listOrganizationActivity(space.owner.id, space.id, 2, 2);
  expect(total).toBe(3);
  expect(items).toHaveLength(1);
});

test('UTCID07: an organization with no activity has an empty log', async () => {
  const space = await h.business();
  await AuditEventModel.deleteMany({ orgId: space.id });
  expect(await listOrganizationActivity(space.owner.id, space.id, 1, 20)).toEqual({ items: [], total: 0 });
});

test('UTCID08: a kind of activity outside the organization log is rejected', async () => {
  const space = await h.business();
  await h.expectError(listOrganizationActivity(space.owner.id, space.id, 1, 20, { group: 'ai_job' }), 'Nhóm hoạt động không hợp lệ.', 400);
});

test('UTCID09: Staff and the Owner of another organization cannot read the log', async () => {
  const space = await h.business();
  const staff = await h.account('staff', space.company._id);
  const other = await h.business('Công ty Khác');
  await h.expectError(activity(space, staff), ONLY_OWNER, 403);
  await h.expectError(listOrganizationActivity(other.owner.id, space.id, 1, 20), ONLY_OWNER, 403);
});

test('UTCID10: the business license and the review policy are part of the log, and a Manager decision shows as LawScan', async () => {
  const space = await h.business();
  const manager = await h.account('manager');
  await recordAudit({ action: 'organization.verification_submit', actor: { id: space.owner.id, role: 'owner' }, orgId: space.id, target: { type: 'organization', id: space.id } });
  await recordAudit({ action: 'organization.verification_reject', actor: { id: manager.id, role: 'manager' }, orgId: space.id, target: { type: 'organization', id: space.id }, changes: { reason: 'Ảnh mờ' } });
  await recordActivity(memberOf(space, space.owner), 'organization.review_policy_update', { type: 'organization', id: space.id }, { revision: 1 });
  const response = await activity(space, space.owner, '?group=organization');
  expect(actions(response)).toEqual(['organization.review_policy_update', 'organization.verification_reject', 'organization.verification_submit']);
  expect(response.body.data[1]).toMatchObject({ actor: { id: null, name: 'LawScan', email: null }, changes: { reason: 'Ảnh mờ' } });
});
