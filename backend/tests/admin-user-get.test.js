// Unit test cases for ADM-05 getUser (UTCID01–UTCID04 in the test-case sheet).
const { start, stop, account, ownerWithCompany, handle, missingId, UserModel } = require('./helpers/admin');
const { getUser } = require('../dist/controllers/userManagement.controller');

beforeAll(start);
afterAll(stop);
const get = (target) => handle(getUser, { params: { id: String(target._id ?? target) } });

test('UTCID01: a Staff account is returned with its organization', async () => {
  const { company } = await ownerWithCompany('Công ty Chi Tiết');
  const staff = await account('staff', company._id);
  const result = await get(staff);
  expect(result.status).toBe(200);
  expect(result.body.data).toEqual({
    id: staff.id, name: staff.name, email: staff.email, role: 'staff', organization: { id: company.id, name: 'Công ty Chi Tiết' },
    isActive: true, emailVerified: true, createdAt: expect.any(Date),
  });
});

test('UTCID02: a platform account has its platform role and no organization', async () => {
  const expert = await account('expert', undefined, { emailVerifiedAt: null });
  expect((await get(expert)).body.data).toMatchObject({ role: 'expert', organization: null, emailVerified: false });
});

test('UTCID03: a deleted account is not found', async () => {
  const gone = await account('user');
  await UserModel.updateOne({ _id: gone._id }, { $set: { deletedAt: new Date() } });
  expect((await get(gone)).error).toMatchObject({ message: 'Không tìm thấy người dùng.', statusCode: 404 });
});

test('UTCID04: an unknown account is not found', async () => {
  expect((await get(missingId())).error).toMatchObject({ message: 'Không tìm thấy người dùng.', statusCode: 404 });
});
