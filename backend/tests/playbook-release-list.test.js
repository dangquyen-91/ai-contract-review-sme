// Unit test cases for PBK-11 listPlaybookReleases (UTCID01–UTCID05 in the test-case sheet).
const h = require('./helpers/playbooks');
const { listPlaybookReleases } = require('../dist/services/playbook/playbookPublish.service');

let manager;
beforeAll(async () => {
  await h.start();
  manager = await h.account('manager');
});
afterAll(h.stop);
beforeEach(h.reset);

test('UTCID01: the seed release is listed as active with its statistics and law verification', async () => {
  const [release] = await listPlaybookReleases();
  expect(release).toMatchObject({ version: '1.3.0', status: 'active', units: 1 + h.seed.bundle.contractPlaybooks.length + h.seed.bundle.clausePlaybooks.length, publishedBy: null });
  expect(release.verification).toMatchObject({ trigger: 'seed', unverifiedRefs: 0 });
  expect(release.verification.legalRefs).toBe(release.verification.verifiedLegalRefs);
});

test('UTCID02: releases are listed newest first, the earlier one superseded', async () => {
  await h.editWages(manager, (draft) => ({ ...draft, title: 'Tiền lương mới' }));
  await h.publish(manager, 'Bản thứ hai');
  const releases = await listPlaybookReleases();
  expect(releases.map((release) => [release.version, release.status])).toEqual([['1.4.0', 'active'], ['1.3.0', 'superseded']]);
  expect(releases[0]).toMatchObject({ notes: 'Bản thứ hai', publishedBy: manager.id });
});

test('UTCID03: law articles that were not found are counted in the release', async () => {
  h.setArticleStatus('article_not_found');
  await h.PlaybookReleaseModel.deleteMany({});
  await h.PlaybookUnitModel.deleteMany({});
  const { seedPlaybookRelease } = require('../dist/services/playbook/playbookRelease.service');
  await seedPlaybookRelease();
  const [release] = await listPlaybookReleases();
  expect(release.verification.unverifiedRefs).toBe(release.verification.legalRefs);
  expect(release.verification.verifiedLegalRefs).toBe(0);
});

test('UTCID04: with no release the list is empty', async () => {
  await h.PlaybookReleaseModel.deleteMany({});
  expect(await listPlaybookReleases()).toEqual([]);
});

test('UTCID05: only a Manager lists the releases', async () => {
  expect((await h.call('get', '/playbook/releases', manager)).body.data).toHaveLength(1);
  expect((await h.call('get', '/playbook/releases', await h.account('owner'))).status).toBe(403);
});
