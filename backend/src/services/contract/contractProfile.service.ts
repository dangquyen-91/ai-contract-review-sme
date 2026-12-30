import { HydratedDocument } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ClauseCategory } from '../../models/clauseTypeTaxonomy.model';
import { ContractProfile, ContractProfileModel } from '../../models/contractProfile.model';
import { OrganizationModel } from '../../models/organization.model';
import { LegalSourceModel } from '../../models/legalSource.model';
import { getTaxonomyByCodes } from '../analysis/clauseTypeTaxonomy.service';
import type { SensitiveDataType } from '../ai/redaction.service';
import { DEFAULT_INDUSTRIES, DEFAULT_PROFILES, DefaultProfile } from './contractProfile.data';
import { LEGAL_SOURCE_CATALOG, LegalSourceCode } from '../legal/legalSourceCatalog.data';
import { inForceSourceFilter, legalSourceAvailability } from '../legal/legalSourceAvailability';
import { applicableChecks } from '../criteria/criteriaSet.service';
import { getActiveCriteriaSet } from '../criteria/criteriaSetRelease.service';

function assertProfileConsistency(profile: DefaultProfile) {
  const categories = new Set(profile.clauseCategories);
  const problems = [
    ...(categories.has('other') ? [] : ['clauseCategories must include "other"']),
    ...(new Set(profile.parties.map((p) => p.code)).size === profile.parties.length
      ? []
      : ['party codes must be unique']),
  ];
  if (problems.length > 0) {
    throw new Error(`Invalid contract profile "${profile.code}": ${problems.join('; ')}`);
  }
}

export async function seedDefaultContractProfiles(): Promise<void> {
  DEFAULT_PROFILES.forEach(assertProfileConsistency);

  await Promise.all(
    DEFAULT_PROFILES.map(({ legalSources, ...profile }) =>
      ContractProfileModel.findOneAndUpdate(
        { code: profile.code },
        {
          $set: {
            aliases: [],
            ...profile,
            governingLaws: legalSources.map((code) => LEGAL_SOURCE_CATALOG[code]),
            legalSourceCodes: legalSources,
          },
        },
        { upsert: true, runValidators: true },
      ),
    ),
  );
}

type ProfileDocument = HydratedDocument<ContractProfile>;

function findIndustry(code: string) {
  return DEFAULT_INDUSTRIES.find((industry) => industry.code === code);
}

export function isIndustryCode(code: string) {
  return Boolean(findIndustry(code));
}

export function industryName(code: string) {
  return findIndustry(code)?.name ?? code;
}

export async function resolveIndustryCode(contract: {
  orgId?: { toString(): string } | null;
  industry?: string | null;
}): Promise<string | null> {
  if (contract.industry) return findIndustry(contract.industry)?.code ?? null;
  if (!contract.orgId) return null;
  const organization = await OrganizationModel.findById(contract.orgId.toString()).select('industry').lean();
  return (organization?.industry && findIndustry(organization.industry)?.code) || null;
}

export async function resolveContractProfile(code: string): Promise<ProfileDocument> {
  const profile = await ContractProfileModel.findOne({ $or: [{ code }, { aliases: code }] });
  if (!profile) {
    throw AppError.badRequest(`Loại hợp đồng không hợp lệ: ${code}`);
  }
  return profile;
}

export async function validateContractContext(
  profile: ProfileDocument,
  context: { ourParty?: string; industry?: string },
) {
  if (context.ourParty && !profile.parties.some((p) => p.code === context.ourParty)) {
    const allowed = profile.parties.map((p) => p.code).join(', ');
    throw AppError.badRequest(`Bên của bạn phải là một trong: ${allowed}`);
  }
  if (context.industry && !findIndustry(context.industry)) {
    throw AppError.badRequest('Ngành kinh doanh không hợp lệ. Vui lòng chọn lại.');
  }
}

export interface ReviewContext {
  profileCode: string;
  contractLabel: string;
  governingLaws: string[];
  legalSourceCodes: string[];
  partyCode?: string;
  partyName?: string;
  industryCode?: string;
  industryName?: string;
  clauseCategories: ClauseCategory[];
  redactionPolicy: SensitiveDataType[];
}

export async function buildReviewContext(
  contract: {
    orgId?: { toString(): string } | null;
    type?: string | null;
    ourParty?: string | null;
    industry?: string | null;
  },
  pinned: { industry?: string | null } = {},
): Promise<ReviewContext> {
  if (!contract.type) {
    throw AppError.conflict('Vui lòng xác nhận loại hợp đồng trước khi rà soát.', 'CONTRACT_NOT_CONFIRMED');
  }
  const profile = await resolveContractProfile(contract.type);
  const industryCode =
    contract.industry ??
    (contract.orgId
      ? (await OrganizationModel.findById(contract.orgId.toString()).select('industry'))?.industry
      : undefined);
  const industry =
    pinned.industry !== undefined
      ? (pinned.industry ? findIndustry(pinned.industry) : undefined)
      : industryCode
        ? findIndustry(industryCode)
        : undefined;
  // An organization may describe its industry in its own words instead of a catalog code.
  const industryName = industry?.name ?? (industryCode && !contract.industry ? industryCode : undefined);
  const baseSourceCodes = [...new Set([...profile.legalSourceCodes, ...(industry?.legalSources ?? [])])];
  const linkedSources = await LegalSourceModel.find({
    $and: [inForceSourceFilter(), { contractTypes: profile.code }, { code: { $nin: baseSourceCodes } }],
  })
    .select('code')
    .lean();

  return {
    profileCode: profile.code,
    contractLabel: profile.promptLabel,
    governingLaws: profile.governingLaws,
    legalSourceCodes: [...baseSourceCodes, ...linkedSources.map((source) => source.code)],
    partyCode: contract.ourParty ?? undefined,
    partyName: profile.parties.find((p) => p.code === contract.ourParty)?.name,
    industryCode: industry?.code,
    industryName,
    clauseCategories: profile.clauseCategories as ClauseCategory[],
    redactionPolicy: profile.redactionPolicy as SensitiveDataType[],
  };
}

export function describeReviewContext(context: ReviewContext): string {
  return [
    `Contract type: Vietnamese ${context.contractLabel}.`,
    context.governingLaws.length > 0
      ? `Main governing Vietnamese law: ${context.governingLaws.join(', ')}.`
      : '',
    context.partyName
      ? `The user is "${context.partyName}" in this contract; "the user's party" means this party.`
      : 'The user has not said which party they are.',
    context.industryName ? `The user's business is in the "${context.industryName}" industry.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function listContractProfiles() {
  const [profiles, criteriaSet] = await Promise.all([
    ContractProfileModel.find().sort({ segment: 1, code: 1 }),
    getActiveCriteriaSet(),
  ]);
  const expectedByProfile = new Map(
    profiles.map((profile) => {
      const contractCriteriaSet = criteriaSet.getContractCriteriaSet(profile.code);
      const checks = contractCriteriaSet ? applicableChecks(contractCriteriaSet.checks, profile.code, null) : [];
      return [
        profile.code,
        checks.flatMap((check) =>
          check.test.kind === 'clause_present'
            ? [{ code: check.test.clauseType, checkCode: check.code, basis: check.basis.kind }]
            : [],
        ),
      ];
    }),
  );
  const taxonomy = getTaxonomyByCodes([
    ...new Set([...expectedByProfile.values()].flatMap((items) => items.map((item) => item.code))),
  ]);
  const clauseName = (code: string) => ({
    code,
    name: taxonomy.find((t) => t.code === code)?.name ?? code,
  });
  const catalogCodes = profiles.flatMap((p) => p.legalSourceCodes);
  const sources = await LegalSourceModel.find({
    $or: [{ code: { $in: catalogCodes } }, { contractTypes: { $in: profiles.map((p) => p.code) } }],
  }).select('code title status contractTypes ingestion.status ingestion.embeddedChunks');
  const availability = await legalSourceAvailability([...catalogCodes, ...sources.map((s) => s.code)]);
  const legalSource = (code: string, linked = false) => {
    const source = sources.find((s) => s.code === code);
    return {
      code,
      name: source?.title ?? LEGAL_SOURCE_CATALOG[code as LegalSourceCode] ?? code,
      linked,
      inKnowledgeBase: Boolean(source),
      inForce: availability.get(code) === 'in_force',
      searchable: Boolean(source && availability.get(code) === 'in_force' && (source.ingestion?.embeddedChunks ?? 0) > 0),
      ingestionStatus: source?.ingestion?.status,
    };
  };
  const linkedSources = (profile: ProfileDocument) =>
    sources
      .filter((s) => s.contractTypes?.includes(profile.code) && !profile.legalSourceCodes.includes(s.code))
      .map((s) => legalSource(s.code, true));

  return profiles.map((profile) => ({
    code: profile.code,
    aliases: profile.aliases,
    name: profile.name,
    segment: profile.segment,
    parties: profile.parties.map(({ code, name }) => ({ code, name })),
    governingLaws: profile.governingLaws,
    legalSources: [...profile.legalSourceCodes.map((code) => legalSource(code)), ...linkedSources(profile)],
    expectedClauses: (expectedByProfile.get(profile.code) ?? []).map((item) => ({
      ...clauseName(item.code),
      checkCode: item.checkCode,
      basis: item.basis,
    })),
    redactionPolicy: profile.redactionPolicy,
    industries: [...DEFAULT_INDUSTRIES]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map(({ code, name }) => ({ code, name })),
  }));
}
