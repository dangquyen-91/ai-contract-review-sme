import type { ClauseCategory } from '../../models/clauseTypeTaxonomy.model';
import {
  allCriteriaSetChecks,
  checkCodesCitingSource,
  fieldLabelKey,
  fieldLabelMap,
  criteriaSetAnchorsForSource,
  SourceAnchor,
} from './criteriaSet.service';
import type { ClauseCriteriaSet, ContractCriteriaSet, FactDefinition, CriteriaSetBundle, CriteriaSetCheck } from './criteriaSetSchema';

export interface CriteriaSetRegistry {
  releaseId: string;
  version: string;
  bundle: CriteriaSetBundle;
  clauseCriteriaSets: ClauseCriteriaSet[];
  contractCriteriaSets: ContractCriteriaSet[];
  checks: CriteriaSetCheck[];
  getClauseCriteriaSet: (clauseType: ClauseCategory) => ClauseCriteriaSet | undefined;
  getContractCriteriaSet: (contractType: string) => ContractCriteriaSet | undefined;
  clauseCriteriaSetOfCheck: (checkCode: string) => ClauseCriteriaSet | undefined;
  fact: (code: string) => FactDefinition | undefined;
  fieldLabel: (key: string) => string | undefined;
  anchorsForSource: (sourceCode: string | null | undefined) => SourceAnchor[];
  checkCodesCitingSource: (sourceCode: string) => string[];
}

export function createCriteriaSetRegistry(
  bundle: CriteriaSetBundle,
  { releaseId, version }: { releaseId: string; version: string },
): CriteriaSetRegistry {
  const { clauseCriteriaSets, contractCriteriaSets } = bundle;
  const checks = allCriteriaSetChecks(clauseCriteriaSets, contractCriteriaSets);
  const byClauseType = new Map(
    clauseCriteriaSets.flatMap((criteriaSet) => criteriaSet.clauseTypes.map((type) => [type, criteriaSet] as const)),
  );
  const byContractType = new Map(contractCriteriaSets.map((criteriaSet) => [criteriaSet.contractType, criteriaSet]));
  const byCheckCode = new Map(
    clauseCriteriaSets.flatMap((criteriaSet) => criteriaSet.checks.map((check) => [check.code, criteriaSet] as const)),
  );
  const facts = new Map(bundle.facts.map((fact) => [fact.code, fact]));
  const fieldLabels = fieldLabelMap(clauseCriteriaSets, contractCriteriaSets);

  return {
    releaseId,
    version,
    bundle,
    clauseCriteriaSets,
    contractCriteriaSets,
    checks,
    getClauseCriteriaSet: (clauseType) => byClauseType.get(clauseType),
    getContractCriteriaSet: (contractType) => byContractType.get(contractType),
    clauseCriteriaSetOfCheck: (checkCode) => byCheckCode.get(checkCode),
    fact: (code) => facts.get(code),
    fieldLabel: (key) => fieldLabels.get(fieldLabelKey(key)),
    anchorsForSource: (sourceCode) => criteriaSetAnchorsForSource(sourceCode, checks),
    checkCodesCitingSource: (sourceCode) => checkCodesCitingSource(sourceCode, checks),
  };
}
