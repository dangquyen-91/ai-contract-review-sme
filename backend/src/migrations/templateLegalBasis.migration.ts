import { ManagedTemplateModel } from '../models/managedTemplate.model';
import { CONTRACT_TEMPLATES, type ContractTemplate } from '../services/drafting/templates';

/*
 * Built-in contract templates are copied into the database once, so later code
 * changes to their legal basis and review notes never reach existing installs.
 * This copies the current built-in `legalBasis` and `reviewNotes` (which cite only
 * laws in the legal knowledge base) into records a Manager has not edited yet
 * (revision 0). Edited records are reported so a Manager can update them by hand.
 * Dry-run by default; re-running after --apply reports every record as current.
 */

type Outcome = 'updated' | 'current' | 'edited_by_manager' | 'no_builtin';

export interface TemplateLegalBasisReport {
  applied: boolean;
  templates: { code: string; outcome: Outcome }[];
}

const sameText = (template: ContractTemplate, builtin: ContractTemplate) =>
  template.legalBasis === builtin.legalBasis &&
  JSON.stringify(template.reviewNotes ?? []) === JSON.stringify(builtin.reviewNotes ?? []);

function withBuiltinText(json: string, builtin: ContractTemplate) {
  const template = JSON.parse(json) as ContractTemplate;
  return JSON.stringify({ ...template, legalBasis: builtin.legalBasis, reviewNotes: builtin.reviewNotes ?? [] });
}

export async function migrateTemplateLegalBasis({ apply }: { apply: boolean }): Promise<TemplateLegalBasisReport> {
  const records = await ManagedTemplateModel.find({ builtinKey: { $ne: null } }).sort({ builtinKey: 1 });
  const templates: TemplateLegalBasisReport['templates'] = [];
  for (const record of records) {
    const builtin = CONTRACT_TEMPLATES.find((item) => item.code === record.builtinKey);
    if (!builtin) {
      templates.push({ code: record.code, outcome: 'no_builtin' });
      continue;
    }
    const draft = JSON.parse(record.draftJson) as ContractTemplate;
    const published = record.publishedJson ? (JSON.parse(record.publishedJson) as ContractTemplate) : null;
    if (sameText(draft, builtin) && (!published || sameText(published, builtin))) {
      templates.push({ code: record.code, outcome: 'current' });
      continue;
    }
    if (record.revision !== 0) {
      templates.push({ code: record.code, outcome: 'edited_by_manager' });
      continue;
    }
    if (apply) {
      // The revision guard keeps a Manager's concurrent save; bumping it makes open editors reload.
      await ManagedTemplateModel.updateOne(
        { _id: record._id, revision: 0 },
        {
          $set: {
            draftJson: withBuiltinText(record.draftJson, builtin),
            ...(record.publishedJson ? { publishedJson: withBuiltinText(record.publishedJson, builtin) } : {}),
          },
          $inc: { revision: 1 },
        },
      );
    }
    templates.push({ code: record.code, outcome: 'updated' });
  }
  return { applied: apply, templates };
}
