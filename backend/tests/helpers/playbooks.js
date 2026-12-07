// Shared setup for the playbook management test cases (PBK-01 to PBK-19): the app over an
// in-memory MongoDB replica set with the clause taxonomy, the contract profiles and the seed
// playbook release 1.3.0. The legal knowledge base lookup that checks cited law articles is a
// fake whose answer each test can set; file storage is a fake. Require this file first.
let articleStatus = 'verified';
jest.mock('../../dist/services/playbook/playbook.service', () => ({
  ...jest.requireActual('../../dist/services/playbook/playbook.service'),
  verifyPlaybookArticleRefs: jest.fn(async (refs) => refs.map((ref) => ({ ...ref, status: articleStatus }))),
}));
jest.mock('../../dist/services/contract/storage.service', () => ({
  ...jest.requireActual('../../dist/services/contract/storage.service'),
  uploadPrivateFile: jest.fn(async (_buffer, folder, name) => ({
    key: `${folder}/${name}`, resourceType: 'raw', deliveryType: 'private', format: String(name).split('.').pop(),
  })),
  deleteContractFile: jest.fn(async () => undefined),
}));

const members = require('./invitations');
const { seedDefaultContractProfiles } = require('../../dist/services/contract/contractProfile.service');
const { seedPlaybookRelease, getActivePlaybook } = require('../../dist/services/playbook/playbookRelease.service');
const { PlaybookUnitModel } = require('../../dist/models/playbookUnit.model');
const { PlaybookReleaseModel } = require('../../dist/models/playbookRelease.model');
const { PlaybookTestRunModel } = require('../../dist/models/playbookTestRun.model');
const { AuditEventModel } = require('../../dist/models/auditEvent.model');
const seed = require('../../dist/data/playbook-seed-1.3.0.json');

/** Sets what the fake law lookup answers for every cited article: verified, article_not_found, ... */
const setArticleStatus = (status) => { articleStatus = status; };

async function start() {
  await members.start();
  await Promise.all([PlaybookUnitModel.init(), PlaybookReleaseModel.init(), PlaybookTestRunModel.init()]);
  await seedDefaultContractProfiles();
}

/** Back to the seed release only: every unit published as in 1.3.0, no test run, no audit event. */
async function reset() {
  articleStatus = 'verified';
  await Promise.all([
    PlaybookUnitModel.deleteMany({}), PlaybookReleaseModel.deleteMany({}),
    PlaybookTestRunModel.deleteMany({}), AuditEventModel.deleteMany({}),
  ]);
  await seedPlaybookRelease();
}

const unitOf = (kind, key) => PlaybookUnitModel.findOne({ kind, key });
const draftOf = (unit) => JSON.parse(unit.draftJson);
const seedClause = (type) => JSON.parse(JSON.stringify(seed.bundle.clausePlaybooks.find((p) => p.clauseTypes.includes(type))));

/** A valid new clause playbook for a clause type no playbook uses yet, with one approved check. */
function newClausePlaybook(type = 'data_protection', code = 'BMDL-01') {
  const base = seedClause('confidentiality');
  return {
    ...base,
    clauseTypes: [type],
    title: 'Bảo vệ dữ liệu cá nhân',
    checks: base.checks.slice(0, 1).map((check) => ({ ...check, code })),
  };
}

/** Saves a draft change to the wages playbook through the API, as the given Manager. */
async function editWages(manager, change) {
  const unit = await unitOf('clause', 'wages');
  const definition = change(draftOf(unit));
  return members.call('patch', `/playbook/units/${unit.id}`, manager, { revision: unit.revision, definition });
}

/** Publishes the current drafts through the API after checking them, as the given Manager. */
async function publish(manager, notes) {
  const candidate = (await members.call('get', '/playbook/candidate', manager)).body.data;
  return members.call('post', '/playbook/publish', manager, {
    baseReleaseId: candidate.baseReleaseId, unitRevisions: candidate.unitRevisions, ...(notes ? { notes } : {}),
  });
}

/** Expects an AppError, or an API response, with this message, status and code. */
async function expectError(pending, message, statusCode, code) {
  const result = await Promise.resolve(pending).catch((error) => error);
  if (result && typeof result.status === 'number' && result.body) {
    expect(result.status).toBe(statusCode);
    expect(result.body.error).toMatchObject({ message, ...(code ? { code } : {}) });
    return result;
  }
  expect(result).toMatchObject({ message, statusCode, ...(code ? { code } : {}) });
  return result;
}

module.exports = {
  ...members, start, reset, setArticleStatus, unitOf, draftOf, seedClause, newClausePlaybook, editWages, publish,
  expectError, getActivePlaybook, seed, PlaybookUnitModel, PlaybookReleaseModel, PlaybookTestRunModel, AuditEventModel,
};
