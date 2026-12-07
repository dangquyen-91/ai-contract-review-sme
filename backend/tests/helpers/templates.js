// Shared setup for the template management test cases (TPL-01 to TPL-08): the built-in
// templates and the Manager's template copies over an in-memory MongoDB replica set.
const members = require('./invitations');
const { ManagedTemplateModel } = require('../../dist/models/managedTemplate.model');
const { getTemplate } = require('../../dist/services/drafting/templates');
const templates = require('../../dist/services/drafting/managedTemplates.service');

async function start() {
  await members.start();
  await templates.ensureManagedTemplates();
}
const manager = () => members.account('manager', undefined, { name: 'Quản lý Mẫu' });
/** The editable part of a template definition, as the editor sends it. */
function editable(definition, changes = {}) {
  const { code, name, description, legalBasis, fields, sections, reviewNotes = [], category } = definition;
  return {
    code, name, description, legalBasis, fields, reviewNotes, ...(category ? { category } : {}),
    sections: sections.map(({ key, title, body, guidance }) => ({ key, title, body, ...(guidance ? { guidance } : {}) })),
    ...changes,
  };
}
const builtin = (code) => ManagedTemplateModel.findOne({ builtinKey: code });
/** A new draft copy of a built-in template. */
const copy = async (user, code = 'housing_purchase', name = `Mẫu thử ${Date.now()}-${Math.random()}`) =>
  templates.createManagedTemplate(user.id, code, name);
/** A copy saved with one changed section body. */
async function edited(user, code = 'housing_purchase') {
  const draft = await copy(user, code);
  const definition = editable(draft.definition);
  definition.sections[0] = { ...definition.sections[0], body: `${definition.sections[0].body}\nCác bên cam kết thực hiện đúng thỏa thuận.` };
  return templates.saveManagedTemplate(user.id, draft.id, draft.revision, definition);
}
async function expectError(pending, message, status) {
  const result = await Promise.resolve(pending).catch((error) => error);
  expect(result).toMatchObject({ message, statusCode: status });
  return result;
}

module.exports = { ...members, ...templates, start, manager, editable, builtin, copy, edited, expectError, getTemplate, ManagedTemplateModel };
