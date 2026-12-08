// Unit test cases for ADM-04 deleteUser (UTCID01–UTCID06 in the test-case sheet).
const { start, stop, account, ownerWithCompany, handle, missingId, UserModel, MembershipModel, AuditEventModel } = require('./helpers/admin');
const { deleteUser } = require('../dist/controllers/userManagement.controller');

beforeAll(start);
afterAll(stop);
let admin;
beforeAll(async () => { admin = await account('administrator'); });
const remove = (target) => handle(deleteUser, { user: { sub: admin.id, role: 'administrator' }, params: { id: String(target._id ?? target) } });

test('UTCID01: a Staff account is deleted with its membership, kept for references, and the deletion is audited', async () => {
  const { company } = await ownerWithCompany();
  const staff = await account('staff', company._id);
  const result = await remove(staff);
  expect(result.status).toBe(204);
  expect(await UserModel.findById(staff._id).lean()).toMatchObject({ isActive: false, deletedAt: expect.any(Date), permissionsVersion: staff.permissionsVersion + 1 });
  expect(await MembershipModel.findOne({ userId: staff._id })).toBeNull();
  const event = await AuditEventModel.findOne({ action: 'user.delete', 'target.id': staff.id }).lean();
  expect(event).toMatchObject({ target: { label: staff.email }, changes: { role: 'staff' } });
});

test('UTCID02: a personal account is deleted', async () => {
  const user = await account('user');
  expect((await remove(user)).status).toBe(204);
});

test('UTCID03: an Administrator cannot delete their own account', async () => {
  expect((await remove(admin)).error).toMatchObject({ message: 'Bạn không thể xóa tài khoản của mình.', statusCode: 409 });
});

test('UTCID04: an Owner who still owns an organization cannot be deleted', async () => {
  const { owner } = await ownerWithCompany();
  expect((await remove(owner)).error).toMatchObject({ message: 'Cần chuyển quyền sở hữu tổ chức trước khi xóa tài khoản owner.', statusCode: 409 });
  expect((await UserModel.findById(owner._id)).deletedAt).toBeFalsy();
});

test('UTCID05: an unknown or already deleted account is not found', async () => {
  const user = await account('user');
  await remove(user);
  for (const target of [user, missingId()]) expect((await remove(target)).error).toMatchObject({ message: 'Không tìm thấy người dùng.', statusCode: 404 });
});

test('UTCID06: an account changed in the meantime is not deleted and keeps its membership', async () => {
  const { company } = await ownerWithCompany();
  const staff = await account('staff', company._id);
  const spy = jest.spyOn(UserModel, 'updateOne').mockResolvedValueOnce({ modifiedCount: 0 });
  try {
    expect((await remove(staff)).error).toMatchObject({ message: 'Tài khoản vừa thay đổi. Vui lòng tải lại.', statusCode: 409 });
  } finally {
    spy.mockRestore();
  }
  expect(await MembershipModel.findOne({ userId: staff._id })).not.toBeNull();
});
