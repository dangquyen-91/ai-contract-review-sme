const express = require('express');
const jwt = require('jsonwebtoken');

jest.mock('../src/config/env', () => ({
  env: { JWT_ACCESS_SECRET: 'organization-access-test-only', DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') },
}));

jest.mock('../src/models/user.model', () => ({
  UserModel: { findOne: jest.fn() },
}));

jest.mock('../src/models/membership.model', () => ({
  MembershipModel: { findOne: jest.fn() },
}));

jest.mock('../src/controllers/organization.controller', () => ({
  createOrganizationHandler: jest.fn((_req, res) => res.status(201).json({ success: true })),
  getOrganizationHandler: jest.fn(),
  listOrganizationsHandler: jest.fn(),
  updateOrganizationHandler: jest.fn(),
  deleteOrganizationHandler: jest.fn(),
  organizationAddressOptionsHandler: jest.fn(),
  submitVerificationHandler: jest.fn(),
  releaseTaxCodeHandler: jest.fn(),
  reviewVerificationHandler: jest.fn(),
  verificationDocumentHandler: jest.fn(),
}));

const router = require('../src/routes/organization.routes').default;
const { createOrganizationHandler } = require('../src/controllers/organization.controller');
const { UserModel } = require('../src/models/user.model');
const { MembershipModel } = require('../src/models/membership.model');
const PLATFORM_ROLES = ['administrator', 'manager', 'expert'];
let server;
let baseUrl;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/organizations', router);
  app.use((error, _req, res, _next) => {
    res.status(error.statusCode || 500).json({ message: error.message });
  });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

beforeEach(() => jest.clearAllMocks());

async function createOrganization(role, orgId) {
  const headers = { 'Content-Type': 'application/json' };
  if (role) {
    const userId = '507f1f77bcf86cd799439011';
    const platform = PLATFORM_ROLES.includes(role);
    UserModel.findOne.mockResolvedValue({
      _id: userId, id: userId, emailVerifiedAt: new Date(), permissionsVersion: 0,
      ...(platform ? { platformRole: role } : {}),
    });
    // Organization roles come from a membership; a stray one on a platform account is ignored.
    const membership = ['owner', 'staff'].includes(role)
      ? { orgId: orgId ?? '507f1f77bcf86cd799439022', role }
      : orgId ? { orgId, role: 'staff' } : null;
    MembershipModel.findOne.mockReturnValue({ session: () => ({ lean: async () => membership }) });
    const access = platform ? { role } : { role: membership?.role ?? 'user', orgId: membership?.orgId };
    const token = jwt.sign({ sub: userId, ...access }, 'organization-access-test-only', { expiresIn: '1m' });
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${baseUrl}/organizations`, {
    method: 'POST', headers, body: JSON.stringify({ name: 'Test organization', taxCode: '0312345673', industry: 'other', addressDetails: { provinceCode: '01', wardCode: '00004', addressLine: '12 Test' } }),
  });
  await response.json();
  return response.status;
}

test.each([undefined, 'existing-organization'])('admin is blocked before creation, orgId=%s', async (orgId) => {
  expect(await createOrganization('administrator', orgId)).toBe(403);
  expect(createOrganizationHandler).not.toHaveBeenCalled();
});

test('unauthenticated requests cannot create organizations', async () => {
  expect(await createOrganization()).toBe(401);
  expect(createOrganizationHandler).not.toHaveBeenCalled();
});

test.each(['owner', 'manager', 'staff', 'expert'])('%s cannot create an organization in this role', async (role) => {
  expect(await createOrganization(role)).toBe(403);
  expect(createOrganizationHandler).not.toHaveBeenCalled();
});

test.each(['user'])('%s retains access to the creation handler', async (role) => {
  expect(await createOrganization(role)).toBe(201);
  expect(createOrganizationHandler).toHaveBeenCalledTimes(1);
});
