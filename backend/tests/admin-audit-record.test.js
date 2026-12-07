// Unit test cases for ADM-09 recordAudit (UTCID01–UTCID05 in the test-case sheet).
const { start, stop, id, AuditEventModel } = require('./helpers/admin');
const { recordAudit } = require('../dist/services/audit/audit.service');
const { logger } = require('../dist/config/logger');

beforeAll(start);
afterAll(stop);
const latest = () => AuditEventModel.findOne().sort({ createdAt: -1, _id: -1 }).lean();

test('UTCID01: the actor, target, workspace and changed values of an action are recorded', async () => {
  const actorId = String(id()), orgId = String(id());
  await recordAudit({
    action: 'member.remove', actor: { id: actorId, role: 'owner' }, target: { type: 'user', id: 'u-1', label: 'nhan-vien@example.com' }, orgId, changes: { role: 'staff' },
  });
  const event = await latest();
  expect(event).toMatchObject({ action: 'member.remove', actorRole: 'owner', target: { type: 'user', id: 'u-1', label: 'nhan-vien@example.com' }, changes: { role: 'staff' } });
  expect([String(event.actorId), String(event.orgId)]).toEqual([actorId, orgId]);
  expect(event.createdAt).toEqual(expect.any(Date));
});

test('UTCID02: an action by the system is recorded without an actor or workspace', async () => {
  await recordAudit({ action: 'payment.fulfilled', actor: { role: 'system' }, target: { type: 'payment' } });
  expect(await latest()).toMatchObject({ actorId: null, actorRole: 'system', orgId: null, target: { type: 'payment', id: null, label: null } });
});

test('UTCID03: empty changes are not stored', async () => {
  await recordAudit({ action: 'account.password_change', actor: { id: String(id()), role: 'user' }, target: { type: 'user' }, changes: {} });
  expect((await latest()).changes).toBeUndefined();
});

test('UTCID04: a failed write is logged and never blocks the action', async () => {
  const warn = jest.spyOn(logger, 'warn').mockImplementation(() => logger);
  const create = jest.spyOn(AuditEventModel, 'create').mockRejectedValueOnce(new Error('db down'));
  try {
    await expect(recordAudit({ action: 'user.create', actor: { role: 'administrator' }, target: { type: 'user' } })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('Could not record an audit event', { action: 'user.create', error: 'db down' });
  } finally {
    create.mockRestore();
    warn.mockRestore();
  }
});

test('UTCID05: an action outside the audit list is refused by the store and only logged', async () => {
  const warn = jest.spyOn(logger, 'warn').mockImplementation(() => logger);
  const before = await AuditEventModel.countDocuments();
  try {
    await expect(recordAudit({ action: 'secret.read', actor: { role: 'administrator' }, target: { type: 'user' } })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith('Could not record an audit event', expect.objectContaining({ action: 'secret.read' }));
  } finally {
    warn.mockRestore();
  }
  expect(await AuditEventModel.countDocuments()).toBe(before);
});
