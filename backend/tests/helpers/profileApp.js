// Shared setup for the profile UTCID tests: an in-memory MongoDB, the app and password accounts.
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const bcrypt = require('bcryptjs');
const { createApp } = require('../../dist/app');
const { logger } = require('../../dist/config/logger');
const { UserModel } = require('../../dist/models/user.model');
const { seedDefaultRoles } = require('../../dist/services/identity/role.service');
const { createAccount } = require('./accounts');

logger.silent = true;
const currentPassword = 'CurrentPassword123!';

/** Starts the database and app before all tests of the file; `context.app` is set once ready. */
function useProfileApp(prefix) {
  const context = { app: undefined };
  let repl, serial = 0;
  beforeAll(async () => {
    repl = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(repl.getUri());
    await seedDefaultRoles();
    await UserModel.init();
    context.app = createApp();
  });
  afterAll(async () => {
    await mongoose.disconnect();
    if (repl) await repl.stop();
  });
  context.user = async (extra = {}) =>
    createAccount({
      name: 'Profile user',
      email: `${prefix}-${++serial}@example.com`,
      passwordHash: await bcrypt.hash(currentPassword, 4),
      ...extra,
    });
  return context;
}

const auth = (account) => `Bearer ${account.testSession.accessToken}`;
const expectError = (response, message, status) => {
  expect(response.status).toBe(status);
  expect(response.body.error.message).toBe(message);
};
module.exports = { useProfileApp, auth, expectError, currentPassword };
