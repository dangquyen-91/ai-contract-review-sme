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
