import type { ClauseCategory } from '../../models/clauseTypeTaxonomy.model';
import {
  allPlaybookChecks,
  checkCodesCitingSource,
  fieldLabelKey,
  fieldLabelMap,
  playbookAnchorsForSource,
  SourceAnchor,
} from './playbook.service';
import type { ClausePlaybook, ContractPlaybook, FactDefinition, PlaybookBundle, PlaybookCheck } from './playbookSchema';

export interface PlaybookRegistry {
  releaseId: string;
  version: string;
  bundle: PlaybookBundle;
  clausePlaybooks: ClausePlaybook[];
  contractPlaybooks: ContractPlaybook[];
  checks: PlaybookCheck[];
  getClausePlaybook: (clauseType: ClauseCategory) => ClausePlaybook | undefined;
  getContractPlaybook: (contractType: string) => ContractPlaybook | undefined;
  clausePlaybookOfCheck: (checkCode: string) => ClausePlaybook | undefined;
  fact: (code: string) => FactDefinition | undefined;
  fieldLabel: (key: string) => string | undefined;
  anchorsForSource: (sourceCode: string | null | undefined) => SourceAnchor[];
  checkCodesCitingSource: (sourceCode: string) => string[];
}

export function createPlaybookRegistry(
  bundle: PlaybookBundle,
  { releaseId, version }: { releaseId: string; version: string },
): PlaybookRegistry {
  const { clausePlaybooks, contractPlaybooks } = bundle;
  const checks = allPlaybookChecks(clausePlaybooks, contractPlaybooks);
  const byClauseType = new Map(
    clausePlaybooks.flatMap((playbook) => playbook.clauseTypes.map((type) => [type, playbook] as const)),
  );
  const byContractType = new Map(contractPlaybooks.map((playbook) => [playbook.contractType, playbook]));
  const byCheckCode = new Map(
    clausePlaybooks.flatMap((playbook) => playbook.checks.map((check) => [check.code, playbook] as const)),
  );
  const facts = new Map(bundle.facts.map((fact) => [fact.code, fact]));
  const fieldLabels = fieldLabelMap(clausePlaybooks, contractPlaybooks);

  return {
    releaseId,
    version,
    bundle,
    clausePlaybooks,
    contractPlaybooks,
    checks,
    getClausePlaybook: (clauseType) => byClauseType.get(clauseType),
    getContractPlaybook: (contractType) => byContractType.get(contractType),
    clausePlaybookOfCheck: (checkCode) => byCheckCode.get(checkCode),
    fact: (code) => facts.get(code),
    fieldLabel: (key) => fieldLabels.get(fieldLabelKey(key)),
    anchorsForSource: (sourceCode) => playbookAnchorsForSource(sourceCode, checks),
    checkCodesCitingSource: (sourceCode) => checkCodesCitingSource(sourceCode, checks),
  };
}
