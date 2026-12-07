import { DEFAULT_TAXONOMY } from './clauseTypeTaxonomy.data';

const TAXONOMY_BY_CODE = new Map(DEFAULT_TAXONOMY.map((entry) => [entry.code as string, entry]));

export function listClauseTaxonomy() {
  return [...DEFAULT_TAXONOMY].sort((a, b) => a.code.localeCompare(b.code));
}

export function getTaxonomyByCodes(codes: readonly string[]) {
  return codes.flatMap((code) => TAXONOMY_BY_CODE.get(code) ?? []);
}

export function clauseTypeView(code?: string | null) {
  const entry = code ? TAXONOMY_BY_CODE.get(code) : undefined;
  return entry ? { code: entry.code, name: entry.name, description: entry.description } : null;
}
