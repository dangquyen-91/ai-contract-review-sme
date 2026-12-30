import mongoose from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ContractProfileModel } from '../../models/contractProfile.model';
import { CriteriaSetUnitModel } from '../../models/criteriaSetUnit.model';
import type { CriteriaSetProfile } from './criteriaSet.service';
import type { ClauseCriteriaSet, ContractCriteriaSet, FactDefinition, CriteriaSetBundle } from './criteriaSetSchema';

const KIND_ORDER: Record<string, number> = { facts: 0, contract: 1, clause: 2 };

export const criteriaSetKey = (criteriaSet: ClauseCriteriaSet | ContractCriteriaSet) =>
  'contractType' in criteriaSet ? `contract:${criteriaSet.contractType}` : `clause:${[...criteriaSet.clauseTypes].sort().join('/')}`;

export async function criteriaSetProfiles(): Promise<CriteriaSetProfile[]> {
  const profiles = await ContractProfileModel.find().select('code clauseCategories parties').lean();
  return profiles.map((profile) => ({
    code: profile.code,
    clauseCategories: profile.clauseCategories,
    parties: profile.parties.map((party) => ({ code: party.code })),
  }));
}

export async function loadCandidate(session?: mongoose.ClientSession) {
  const units = (await CriteriaSetUnitModel.find({ status: 'active' }).sort({ createdAt: 1, _id: 1 }).session(session ?? null)).sort(
    (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind],
  );
  const factsUnit = units.find((unit) => unit.kind === 'facts');
  if (!factsUnit) throw AppError.internal('Thiếu danh sách điều kiện áp dụng.');
  const bundle: CriteriaSetBundle = {
    facts: JSON.parse(factsUnit.draftJson) as FactDefinition[],
    clauseCriteriaSets: units.filter((unit) => unit.kind === 'clause').map((unit) => JSON.parse(unit.draftJson) as ClauseCriteriaSet),
    contractCriteriaSets: units.filter((unit) => unit.kind === 'contract').map((unit) => JSON.parse(unit.draftJson) as ContractCriteriaSet),
  };
  return { units, bundle, unitRevisions: units.map((unit) => ({ unitId: unit.id as string, revision: unit.revision })) };
}
