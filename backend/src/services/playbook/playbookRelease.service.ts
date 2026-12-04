import mongoose from 'mongoose';
import { logger } from '../../config/logger';
import { AppError } from '../../errors/AppError';
import { PlaybookReleaseModel } from '../../models/playbookRelease.model';
import { PlaybookUnitKind, PlaybookUnitModel } from '../../models/playbookUnit.model';
import {
  ArticleRefResult,
  bundleArticleRefs,
  findPlaybookProblems,
  verifyPlaybookArticleRefs,
} from './playbook.service';
import { createPlaybookRegistry, PlaybookRegistry } from './playbookRegistry';
import { PlaybookBundle, playbookBundleSchema } from './playbookSchema';
import seedFile from '../../data/playbook-seed-1.3.0.json';

const REGISTRY_CACHE_LIMIT = 8;
const PLAYBOOK_SEED_VERSION = seedFile.version;
export const FACTS_UNIT_KEY = 'facts';
export const FACTS_UNIT_TITLE = 'Điều kiện áp dụng tiêu chí';

const registries = new Map<string, Promise<PlaybookRegistry>>();

async function loadRegistry(releaseId: string): Promise<PlaybookRegistry> {
  const release = await PlaybookReleaseModel.findById(releaseId).select('+definitionJson').lean();
  if (!release) throw AppError.notFound('Không tìm thấy phiên bản bộ tiêu chí rà soát.');
  const bundle = playbookBundleSchema.parse(JSON.parse(release.definitionJson));
  return createPlaybookRegistry(bundle, { releaseId: String(release._id), version: release.version });
}

export function getPlaybookRelease(releaseId: string): Promise<PlaybookRegistry> {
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
  (await PlaybookReleaseModel.findOne({ status: 'active' }).select('_id').lean())?._id;

export async function getActiveReleaseId(): Promise<string> {
  let activeId = await findActiveReleaseId();
  if (!activeId) {
    await seedPlaybookRelease();
    activeId = await findActiveReleaseId();
  }
  if (!activeId) throw AppError.internal('Chưa có bộ tiêu chí rà soát đang áp dụng.');
  return String(activeId);
}

export async function getActivePlaybook(): Promise<PlaybookRegistry> {
  return getPlaybookRelease(await getActiveReleaseId());
}

export async function activeReleaseUnitIds(): Promise<Set<string>> {
  const active = await PlaybookReleaseModel.findOne({ status: 'active' }).select('unitRevisions').lean();
  return new Set((active?.unitRevisions ?? []).map((entry) => String(entry.unitId)));
}

export function hasPendingChanges(
  unit: { status: string; draftJson: string; publishedJson?: string | null },
  inActiveRelease: boolean,
) {
  if (unit.status === 'retired') return inActiveRelease;
  return !inActiveRelease || unit.draftJson !== unit.publishedJson;
}

export function releaseStatsOf(bundle: PlaybookBundle, verification: ArticleRefResult[]) {
  const checks = [...bundle.clausePlaybooks, ...bundle.contractPlaybooks].flatMap((playbook) => playbook.checks);
  return {
    facts: bundle.facts.length,
    clausePlaybooks: bundle.clausePlaybooks.length,
    contractPlaybooks: bundle.contractPlaybooks.length,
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
  const registry = await getPlaybookRelease(String(activeId));
  const verification = verificationOf(await verifyPlaybookArticleRefs(bundleArticleRefs(registry.bundle)), trigger);
  await PlaybookReleaseModel.updateOne({ _id: activeId, status: 'active' }, { $set: { verification } });
  return { releaseId: registry.releaseId, version: registry.version, verification };
}

export function requestPlaybookRecheck(trigger: string) {
  recheckActiveRelease(trigger).catch((err) =>
    logger.warn('Could not re-check the playbook legal references', {
      trigger,
      error: err instanceof Error ? err.message : String(err),
    }),
  );
}

export function unitsOfBundle(bundle: PlaybookBundle): { kind: PlaybookUnitKind; key: string; title: string; json: string }[] {
  return [
    { kind: 'facts', key: FACTS_UNIT_KEY, title: FACTS_UNIT_TITLE, json: JSON.stringify(bundle.facts) },
    ...bundle.clausePlaybooks.map((playbook) => ({
      kind: 'clause' as const,
      key: playbook.clauseTypes[0],
      title: playbook.title,
      json: JSON.stringify(playbook),
    })),
    ...bundle.contractPlaybooks.map((playbook) => ({
      kind: 'contract' as const,
      key: playbook.contractType,
      title: playbook.title,
      json: JSON.stringify(playbook),
    })),
  ];
}

export async function seedPlaybookRelease(): Promise<void> {
  await Promise.all([PlaybookUnitModel.init(), PlaybookReleaseModel.init()]);
  if (await PlaybookReleaseModel.exists({})) return;

  const bundle = playbookBundleSchema.parse(seedFile.bundle);
  const problems = findPlaybookProblems(bundle);
  if (problems.length > 0) {
    throw new Error(`Invalid review playbook seed ${PLAYBOOK_SEED_VERSION}:\n- ${problems.join('\n- ')}`);
  }
  const verification = await verifyPlaybookArticleRefs(bundleArticleRefs(bundle));

  try {
    await mongoose.connection.transaction(async (session) => {
      const units = await PlaybookUnitModel.create(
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
      await PlaybookReleaseModel.create(
        [
          {
            version: PLAYBOOK_SEED_VERSION,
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
  logger.info(`Seeded review playbook release ${PLAYBOOK_SEED_VERSION}`);
}

export async function checkPlaybooksOnStartup(): Promise<void> {
  const playbook = await getActivePlaybook();
  const problems = findPlaybookProblems(playbook.bundle);
  if (problems.length > 0) {
    logger.error(`Active review playbook ${playbook.version} has problems`, { problems });
  }

  const results = await verifyPlaybookArticleRefs(bundleArticleRefs(playbook.bundle));
  await PlaybookReleaseModel.updateOne(
    { _id: playbook.releaseId, status: 'active' },
    { $set: { verification: verificationOf(results, 'startup') } },
  );
  const unverified = results.filter((result) => result.status !== 'verified');
  if (unverified.length > 0) {
    logger.warn('Some playbook legal references cannot be verified in the legal knowledge base', {
      references: unverified.map(
        ({ checkCode, ref, status }) => `${checkCode} ${ref.sourceCode} Điều ${ref.article}: ${status}`,
      ),
    });
  }

  const stats = releaseStatsOf(playbook.bundle, results);
  logger.info(
    `Review playbook ${playbook.version}: ${stats.clausePlaybooks} clause playbooks, ${stats.contractPlaybooks} contract playbooks, ` +
      `${stats.checks} checks (${stats.approvedChecks} approved), ` +
      `${stats.verifiedLegalRefs}/${stats.legalRefs} legal references verified`,
  );
}
