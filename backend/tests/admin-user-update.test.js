// Unit test cases for ADM-03 updateUser (UTCID01–UTCID10 in the test-case sheet).
const { start, stop, account, ownerWithCompany, handle, missingId, UserModel, AuditEventModel } = require('./helpers/admin');
const { updateUser } = require('../dist/controllers/userManagement.controller');

beforeAll(start);
afterAll(stop);
let admin;
beforeAll(async () => { admin = await account('administrator'); });
const update = (target, body) => handle(updateUser, { user: { sub: admin.id, role: 'administrator' }, params: { id: String(target._id ?? target) }, body });
const auditOf = (target) => AuditEventModel.find({ action: 'user.update', 'target.id': target.id }).lean();

test('UTCID01: a new name and email are saved, the email must be verified again and the change is audited', async () => {
  const target = await account('user');
  const result = await update(target, { name: 'Tên Đã Đổi', email: 'email-moi@example.com' });
  expect(result.status).toBe(200);
  expect(result.body.data).toMatchObject({ name: 'Tên Đã Đổi', email: 'email-moi@example.com', emailVerified: false });
  expect((await UserModel.findById(target._id)).permissionsVersion).toBe(target.permissionsVersion + 1);
  const [event] = await auditOf(target);
  expect(event.changes).toEqual({ name: { from: target.name, to: 'Tên Đã Đổi' }, email: { from: target.email, to: 'email-moi@example.com' } });
});

test('UTCID02: a personal user can be made a Manager, which skips onboarding', async () => {
  const target = await account('user');
  const result = await update(target, { role: 'manager' });
  expect(result.body.data.role).toBe('manager');
  expect(await UserModel.findById(target._id).lean()).toMatchObject({ platformRole: 'manager', hasCompletedOnboarding: true });
  expect((await auditOf(target))[0].changes).toEqual({ role: { from: 'user', to: 'manager' } });
});

test('UTCID03: an account can be locked', async () => {
  const target = await account('expert');
  expect((await update(target, { isActive: false })).body.data.isActive).toBe(false);
  expect((await auditOf(target))[0].changes).toEqual({ isActive: { from: true, to: false } });
});

test('UTCID04: saving the same values records no audit event', async () => {
  const target = await account('user');
  const result = await update(target, { name: target.name, isActive: true });
  expect(result.status).toBe(200);
  expect(await auditOf(target)).toEqual([]);
});

test('UTCID05: an Administrator cannot lock their own account or change their own role', async () => {
  for (const body of [{ isActive: false }, { role: 'manager' }])
    expect((await update(admin, body)).error).toMatchObject({ message: 'Bạn không thể tự khóa hoặc thay đổi vai trò của mình.', statusCode: 409 });
});

test('UTCID06: an organization Owner cannot be locked or given another role', async () => {
  const { owner } = await ownerWithCompany();
  expect((await update(owner, { isActive: false })).error).toMatchObject({ message: 'Cần chuyển quyền sở hữu tổ chức trước khi thay đổi tài khoản owner.', statusCode: 409 });
});

test('UTCID07: a member of an organization cannot be given a platform role here', async () => {
  const { company } = await ownerWithCompany();
  const staff = await account('staff', company._id);
  expect((await update(staff, { role: 'expert' })).error).toMatchObject({
    message: 'Vai trò không phù hợp với tổ chức hiện tại. Hãy dùng quy trình thành viên để thay đổi tổ chức.', statusCode: 400,
  });
});

test('UTCID08: an unknown or deleted account is not found', async () => {
  const gone = await account('user');
  await UserModel.updateOne({ _id: gone._id }, { $set: { deletedAt: new Date() } });
  for (const target of [missingId(), gone]) expect((await update(target, { name: 'Không Có' })).error).toMatchObject({ message: 'Không tìm thấy người dùng.', statusCode: 404 });
});

test('UTCID09: an account changed by someone else in the meantime is not overwritten', async () => {
  const target = await account('user');
  const spy = jest.spyOn(UserModel, 'findOneAndUpdate').mockReturnValueOnce({ select: async () => null });
  try {
    expect((await update(target, { name: 'Ghi Đè' })).error).toMatchObject({ message: 'Tài khoản vừa thay đổi. Vui lòng tải lại.', statusCode: 409 });
  } finally {
    spy.mockRestore();
  }
});

test('UTCID10: an empty change or an unknown field is rejected', async () => {
  const target = await account('user');
  expect((await update(target, {})).error.issues[0].message).toBe('Vui lòng cập nhật ít nhất một trường.');
  expect((await update(target, { passwordHash: 'x' })).error).toMatchObject({ name: 'ZodError' });
});
