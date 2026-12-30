import mongoose from 'mongoose';
import { logger } from '../../config/logger';
import { AppError } from '../../errors/AppError';
import { CriteriaSetReleaseModel } from '../../models/criteriaSetRelease.model';
import { CriteriaSetUnitKind, CriteriaSetUnitModel } from '../../models/criteriaSetUnit.model';
import {
  ArticleRefResult,
  bundleArticleRefs,
  findCriteriaSetProblems,
  verifyCriteriaSetArticleRefs,
} from './criteriaSet.service';
import { createCriteriaSetRegistry, CriteriaSetRegistry } from './criteriaSetRegistry';
import { CriteriaSetBundle, criteriaSetBundleSchema } from './criteriaSetSchema';
import seedFile from '../../data/criteria-set-seed-1.3.0.json';

const REGISTRY_CACHE_LIMIT = 8;
const CRITERIA_SET_SEED_VERSION = seedFile.version;
export const FACTS_UNIT_KEY = 'facts';
export const FACTS_UNIT_TITLE = 'Điều kiện áp dụng tiêu chí';

const registries = new Map<string, Promise<CriteriaSetRegistry>>();

async function loadRegistry(releaseId: string): Promise<CriteriaSetRegistry> {
  const release = await CriteriaSetReleaseModel.findById(releaseId).select('+definitionJson').lean();
  if (!release) throw AppError.notFound('Không tìm thấy phiên bản bộ tiêu chí rà soát.');
  const bundle = criteriaSetBundleSchema.parse(JSON.parse(release.definitionJson));
  return createCriteriaSetRegistry(bundle, { releaseId: String(release._id), version: release.version });
}

export function getCriteriaSetRelease(releaseId: string): Promise<CriteriaSetRegistry> {
  const cached = registries.get(releaseId);
  if (cached) {
    registries.delete(releaseId);
    registries.set(releaseId, cached);
    return cached;
  }
  const loading = loadRegistry(releaseId);
  registries.set(releaseId, loading);
  loading.catch(() => registries.delete(releaseId));
  while (registries.size > REGISTRY_CACHE_LIMIT) {
    const oldest = registries.keys().next().value;
    if (oldest === undefined) break;
    registries.delete(oldest);
  }
  return loading;
}

const findActiveReleaseId = async () =>
  (await CriteriaSetReleaseModel.findOne({ status: 'active' }).select('_id').lean())?._id;

export async function getActiveReleaseId(): Promise<string> {
  let activeId = await findActiveReleaseId();
  if (!activeId) {
    await seedCriteriaSetRelease();
    activeId = await findActiveReleaseId();
  }
  if (!activeId) throw AppError.internal('Chưa có bộ tiêu chí rà soát đang áp dụng.');
  return String(activeId);
}

export async function getActiveCriteriaSet(): Promise<CriteriaSetRegistry> {
  return getCriteriaSetRelease(await getActiveReleaseId());
}

export async function activeReleaseUnitIds(): Promise<Set<string>> {
  const active = await CriteriaSetReleaseModel.findOne({ status: 'active' }).select('unitRevisions').lean();
  return new Set((active?.unitRevisions ?? []).map((entry) => String(entry.unitId)));
}

export function hasPendingChanges(
  unit: { status: string; draftJson: string; publishedJson?: string | null },
  inActiveRelease: boolean,
) {
  if (unit.status === 'retired') return inActiveRelease;
  return !inActiveRelease || unit.draftJson !== unit.publishedJson;
}

export function releaseStatsOf(bundle: CriteriaSetBundle, verification: ArticleRefResult[]) {
  const checks = [...bundle.clauseCriteriaSets, ...bundle.contractCriteriaSets].flatMap((criteriaSet) => criteriaSet.checks);
  return {
    facts: bundle.facts.length,
    clauseCriteriaSets: bundle.clauseCriteriaSets.length,
    contractCriteriaSets: bundle.contractCriteriaSets.length,
    checks: checks.length,
    approvedChecks: checks.filter((check) => check.review.status === 'approved').length,
    legalRefs: verification.length,
    verifiedLegalRefs: verification.filter((result) => result.status === 'verified').length,
  };
}

export const unverifiedRefOf = ({ checkCode, ref, status }: ArticleRefResult) => ({
  checkCode,
  sourceCode: ref.sourceCode,
  article: ref.article,
  clause: ref.clause,
  verifyText: ref.verifyText,
  status,
});

export function verificationOf(results: ArticleRefResult[], trigger: string) {
  return {
    checkedAt: new Date(),
    trigger,
    legalRefs: results.length,
    verifiedLegalRefs: results.filter((result) => result.status === 'verified').length,
    unverifiedRefs: results.filter((result) => result.status !== 'verified').map(unverifiedRefOf),
  };
}

export async function recheckActiveRelease(trigger: string) {
  const activeId = await findActiveReleaseId();
  if (!activeId) return null;
  const registry = await getCriteriaSetRelease(String(activeId));
  const verification = verificationOf(await verifyCriteriaSetArticleRefs(bundleArticleRefs(registry.bundle)), trigger);
  await CriteriaSetReleaseModel.updateOne({ _id: activeId, status: 'active' }, { $set: { verification } });
  return { releaseId: registry.releaseId, version: registry.version, verification };
}

export function requestCriteriaSetRecheck(trigger: string) {
  recheckActiveRelease(trigger).catch((err) =>
    logger.warn('Could not re-check the criteria set legal references', {
      trigger,
      error: err instanceof Error ? err.message : String(err),
    }),
  );
}

export function unitsOfBundle(bundle: CriteriaSetBundle): { kind: CriteriaSetUnitKind; key: string; title: string; json: string }[] {
  return [
    { kind: 'facts', key: FACTS_UNIT_KEY, title: FACTS_UNIT_TITLE, json: JSON.stringify(bundle.facts) },
    ...bundle.clauseCriteriaSets.map((criteriaSet) => ({
      kind: 'clause' as const,
      key: criteriaSet.clauseTypes[0],
      title: criteriaSet.title,
      json: JSON.stringify(criteriaSet),
    })),
    ...bundle.contractCriteriaSets.map((criteriaSet) => ({
      kind: 'contract' as const,
      key: criteriaSet.contractType,
      title: criteriaSet.title,
      json: JSON.stringify(criteriaSet),
    })),
  ];
}

export async function seedCriteriaSetRelease(): Promise<void> {
  await Promise.all([CriteriaSetUnitModel.init(), CriteriaSetReleaseModel.init()]);
  if (await CriteriaSetReleaseModel.exists({})) return;

  const bundle = criteriaSetBundleSchema.parse(seedFile.bundle);
  const problems = findCriteriaSetProblems(bundle);
  if (problems.length > 0) {
    throw new Error(`Invalid review criteria set seed ${CRITERIA_SET_SEED_VERSION}:\n- ${problems.join('\n- ')}`);
  }
  const verification = await verifyCriteriaSetArticleRefs(bundleArticleRefs(bundle));

  try {
    await mongoose.connection.transaction(async (session) => {
      const units = await CriteriaSetUnitModel.create(
        unitsOfBundle(bundle).map(({ kind, key, title, json }) => ({
          kind,
          key,
          title,
          draftJson: json,
          publishedJson: json,
          hasUnpublishedChanges: false,
        })),
        { session, ordered: true },
      );
      await CriteriaSetReleaseModel.create(
        [
          {
            version: CRITERIA_SET_SEED_VERSION,
            status: 'active',
            definitionJson: JSON.stringify(bundle),
            notes: 'Bộ tiêu chí khởi tạo từ dữ liệu có sẵn của hệ thống.',
            stats: releaseStatsOf(bundle, verification),
            verification: verificationOf(verification, 'seed'),
            unitRevisions: units.map((unit) => ({ unitId: unit._id, revision: unit.revision })),
            publishedAt: new Date(),
          },
        ],
        { session },
      );
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return;
    throw err;
  }
  logger.info(`Seeded review criteria set release ${CRITERIA_SET_SEED_VERSION}`);
}

export async function checkCriteriaSetsOnStartup(): Promise<void> {
  const criteriaSet = await getActiveCriteriaSet();
  const problems = findCriteriaSetProblems(criteriaSet.bundle);
  if (problems.length > 0) {
    logger.error(`Active review criteria set ${criteriaSet.version} has problems`, { problems });
  }

  const results = await verifyCriteriaSetArticleRefs(bundleArticleRefs(criteriaSet.bundle));
  await CriteriaSetReleaseModel.updateOne(
    { _id: criteriaSet.releaseId, status: 'active' },
    { $set: { verification: verificationOf(results, 'startup') } },
  );
  const unverified = results.filter((result) => result.status !== 'verified');
  if (unverified.length > 0) {
    logger.warn('Some criteria set legal references cannot be verified in the legal knowledge base', {
      references: unverified.map(
        ({ checkCode, ref, status }) => `${checkCode} ${ref.sourceCode} Điều ${ref.article}: ${status}`,
      ),
    });
  }

  const stats = releaseStatsOf(criteriaSet.bundle, results);
  logger.info(
    `Review criteria set ${criteriaSet.version}: ${stats.clauseCriteriaSets} clause criteria sets, ${stats.contractCriteriaSets} contract criteria sets, ` +
      `${stats.checks} checks (${stats.approvedChecks} approved), ` +
      `${stats.verifiedLegalRefs}/${stats.legalRefs} legal references verified`,
  );
}
