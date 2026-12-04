import mongoose from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ContractProfileModel } from '../../models/contractProfile.model';
import { PlaybookUnitModel } from '../../models/playbookUnit.model';
import type { PlaybookProfile } from './playbook.service';
import type { ClausePlaybook, ContractPlaybook, FactDefinition, PlaybookBundle } from './playbookSchema';

const KIND_ORDER: Record<string, number> = { facts: 0, contract: 1, clause: 2 };

export const playbookKey = (playbook: ClausePlaybook | ContractPlaybook) =>
  'contractType' in playbook ? `contract:${playbook.contractType}` : `clause:${[...playbook.clauseTypes].sort().join('/')}`;

export async function playbookProfiles(): Promise<PlaybookProfile[]> {
  const profiles = await ContractProfileModel.find().select('code clauseCategories parties').lean();
  return profiles.map((profile) => ({
    code: profile.code,
    clauseCategories: profile.clauseCategories,
    parties: profile.parties.map((party) => ({ code: party.code })),
  }));
}

export async function loadCandidate(session?: mongoose.ClientSession) {
  const units = (await PlaybookUnitModel.find({ status: 'active' }).sort({ createdAt: 1, _id: 1 }).session(session ?? null)).sort(
    (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind],
  );
  const factsUnit = units.find((unit) => unit.kind === 'facts');
  if (!factsUnit) throw AppError.internal('Thiếu danh sách điều kiện áp dụng.');
  const bundle: PlaybookBundle = {
    facts: JSON.parse(factsUnit.draftJson) as FactDefinition[],
    clausePlaybooks: units.filter((unit) => unit.kind === 'clause').map((unit) => JSON.parse(unit.draftJson) as ClausePlaybook),
    contractPlaybooks: units.filter((unit) => unit.kind === 'contract').map((unit) => JSON.parse(unit.draftJson) as ContractPlaybook),
  };
  return { units, bundle, unitRevisions: units.map((unit) => ({ unitId: unit.id as string, revision: unit.revision })) };
}
