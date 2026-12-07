import type { ContractTemplate } from './templates';
import { walkStudio, type StudioNode } from './studioDocument';

/** Keys of the template fields placed in the document. */
export function linkedFieldKeys(document: StudioNode) {
  const keys = new Set<string>();
  walkStudio(document, (node) => {
    if (node.type === 'templateField' || node.type === 'templateItems') keys.add(String(node.attrs?.key));
  });
  return keys;
}

/**
 * Whether the draft's text came from an uploaded file rather than a template. Drafts saved before
 * `source` was recorded count as uploaded when their document holds no template field.
 */
export function isUploadedDraft(draft: { source?: string | null; documentJson?: string | null }) {
  if (draft.source) return draft.source === 'import';
  return Boolean(draft.documentJson) && linkedFieldKeys(JSON.parse(draft.documentJson!)).size === 0;
}

/**
 * Required fields an uploaded text still lacks. It only requires the fields placed in it: the
 * others are written in the file's own words and need not be filled.
 */
export function missingPlacedFields(template: ContractTemplate, document: StudioNode, input: Record<string, string>) {
  const linked = linkedFieldKeys(document);
  return template.fields.filter((field) => {
    const value = input[field.key]?.trim() ?? '';
    return field.required && linked.has(field.key) && (!value || value === '[]');
  });
}
