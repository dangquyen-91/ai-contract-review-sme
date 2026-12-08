// The review playbook of the seed release, built without a database: the same registry the
// review loads from the active release, for tests that run one review step on its own.
const seed = require('../../dist/data/playbook-seed-1.3.0.json');
const { playbookBundleSchema } = require('../../dist/services/playbook/playbookSchema');
const { createPlaybookRegistry } = require('../../dist/services/playbook/playbookRegistry');

const playbook = createPlaybookRegistry(playbookBundleSchema.parse(seed.bundle), { releaseId: 'seed-test', version: seed.version });

module.exports = { playbook };
