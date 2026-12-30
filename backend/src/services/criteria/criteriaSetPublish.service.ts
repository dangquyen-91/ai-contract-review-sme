import mongoose, { HydratedDocument } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { CriteriaSetRelease, CriteriaSetReleaseModel } from '../../models/criteriaSetRelease.model';
import { CriteriaSetUnit, CriteriaSetUnitModel } from '../../models/criteriaSetUnit.model';
import { bundleArticleRefs, findCriteriaSetProblems, verifyCriteriaSetArticleRefs } from './criteriaSet.service';
import { loadCandidate, criteriaSetKey, criteriaSetProfiles } from './criteriaSetCandidate.service';
import { testRunRequirement } from './criteriaSetTestRun.service';
import {
  getActiveCriteriaSet,
  getCriteriaSetRelease,
  hasPendingChanges,
  releaseStatsOf,
  unverifiedRefOf,
} from './criteriaSetRelease.service';
import {
  ClauseCriteriaSet,
  ContractCriteriaSet,
  FactDefinition,
  CriteriaSetBundle,
  criteriaSetBundleSchema,
  CriteriaSetCheck,
} from './criteriaSetSchema';

type UnitDoc = HydratedDocument<CriteriaSetUnit>;

export interface UnitRevision {
  unitId: string;
  revision: number;
}

export interface PublishInput {
  baseReleaseId: string;
  unitRevisions: UnitRevision[];
  notes?: string;
}

function diffBy<T>(before: T[], after: T[], keyOf: (item: T) => string) {
  const beforeByKey = new Map(before.map((item) => [keyOf(item), item]));
  const afterByKey = new Map(after.map((item) => [keyOf(item), item]));
  return {
    added: [...afterByKey.entries()].filter(([key]) => !beforeByKey.has(key)).map(([, item]) => item),
    removed: [...beforeByKey.entries()].filter(([key]) => !afterByKey.has(key)).map(([, item]) => item),
    changed: [...afterByKey.entries()]
      .filter(([key, item]) => beforeByKey.has(key) && JSON.stringify(beforeByKey.get(key)) !== JSON.stringify(item))
      .map(([key, item]) => ({ before: beforeByKey.get(key) as T, after: item })),
  };
}

const checksOf = (bundle: CriteriaSetBundle) =>
  [...bundle.clauseCriteriaSets, ...bundle.contractCriteriaSets].flatMap((criteriaSet) => criteriaSet.checks);

const changedParts = (before: object, after: object) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => JSON.stringify((before as Record<string, unknown>)[key]) !== JSON.stringify((after as Record<string, unknown>)[key]),
  );

export function diffBundles(before: CriteriaSetBundle | null, after: CriteriaSetBundle) {
  const facts = diffBy(before?.facts ?? [], after.facts, (fact) => fact.code);
  const criteriaSets = diffBy<ClauseCriteriaSet | ContractCriteriaSet>(
    before ? [...before.clauseCriteriaSets, ...before.contractCriteriaSets] : [],
    [...after.clauseCriteriaSets, ...after.contractCriteriaSets],
    criteriaSetKey,
  );
  const checks = diffBy<CriteriaSetCheck>(before ? checksOf(before) : [], checksOf(after), (check) => check.code);
  const brief = (check: CriteriaSetCheck) => ({ code: check.code, title: check.title });
  const criteriaSetBrief = (criteriaSet: ClauseCriteriaSet | ContractCriteriaSet) => ({ key: criteriaSetKey(criteriaSet), title: criteriaSet.title });
  const factBrief = (fact: FactDefinition) => ({ code: fact.code, label: fact.label });
  const result = {
    facts: {
      added: facts.added.map(factBrief),
      removed: facts.removed.map(factBrief),
      changed: facts.changed.map(({ before: old, after: next }) => ({ ...factBrief(next), parts: changedParts(old, next) })),
    },
    criteriaSets: {
      added: criteriaSets.added.map(criteriaSetBrief),
      removed: criteriaSets.removed.map(criteriaSetBrief),
      changed: criteriaSets.changed.map(({ after: next }) => criteriaSetBrief(next)),
    },
    checks: {
      added: checks.added.map(brief),
      removed: checks.removed.map(brief),
      changed: checks.changed.map(({ before: old, after: next }) => ({ ...brief(next), parts: changedParts(old, next) })),
    },
  };
  const empty = [result.facts, result.criteriaSets, result.checks].every((group) =>
    Object.values(group).every((items) => items.length === 0),
  );
  return { ...result, empty };
}


async function inspectBundle(bundle: CriteriaSetBundle) {
  const parsed = criteriaSetBundleSchema.safeParse(bundle);
  if (!parsed.success) {
    return {
      problems: parsed.error.issues.slice(0, 50).map((issue) => `${issue.path.join('.')}: ${issue.message}`),
      unverifiedRefs: [],
      stats: releaseStatsOf(bundle, []),
    };
  }
  const problems = findCriteriaSetProblems(parsed.data, await criteriaSetProfiles());
  const verification = await verifyCriteriaSetArticleRefs(bundleArticleRefs(parsed.data));
  return {
    problems,
    unverifiedRefs: verification.filter((result) => result.status !== 'verified').map(unverifiedRefOf),
    stats: releaseStatsOf(parsed.data, verification),
  };
}

export async function checkCriteriaSetCandidate() {
  const [{ units, bundle, unitRevisions }, active] = await Promise.all([loadCandidate(), getActiveCriteriaSet()]);
  const [inspection, testRun] = await Promise.all([inspectBundle(bundle), testRunRequirement(bundle, active.bundle)]);
  const changes = diffBundles(active.bundle, bundle);
  return {
    valid: inspection.problems.length === 0 && inspection.unverifiedRefs.length === 0,
    nothingToPublish: changes.empty,
    ...inspection,
    changes,
    baseReleaseId: active.releaseId,
    baseVersion: active.version,
    unitRevisions,
    pendingUnits: units.filter((unit) => unit.hasUnpublishedChanges).map((unit) => ({ id: unit.id as string, title: unit.title })),
    testRun,
  };
}

async function nextVersion() {
  const versions = await CriteriaSetReleaseModel.find().select('version').lean();
  const parsed = versions
    .map((release) => /^(\d+)\.(\d+)\.(\d+)$/.exec(release.version))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => [Number(match[1]), Number(match[2])] as const)
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const [major, minor] = parsed[0] ?? [1, -1];
  return `${major}.${minor + 1}.0`;
}

const sameRevisions = (a: UnitRevision[], b: UnitRevision[]) => {
  const key = (list: UnitRevision[]) => list.map((entry) => `${entry.unitId}:${entry.revision}`).sort().join(',');
  return key(a) === key(b);
};

const candidateChanged = () =>
  AppError.conflict(
    'Bộ tiêu chí vừa thay đổi sau lần kiểm tra. Vui lòng kiểm tra lại trước khi áp dụng.',
    'CRITERIA_SET_CANDIDATE_CHANGED',
  );

function releaseSummary(release: HydratedDocument<CriteriaSetRelease> | (CriteriaSetRelease & { _id: unknown })) {
  return {
    id: String(release._id),
    version: release.version,
    status: release.status,
    notes: release.notes,
    stats: release.stats,
    units: release.unitRevisions.length,
    verification: release.verification
      ? {
          checkedAt: release.verification.checkedAt,
          trigger: release.verification.trigger,
          legalRefs: release.verification.legalRefs,
          verifiedLegalRefs: release.verification.verifiedLegalRefs,
          unverifiedRefs: release.verification.unverifiedRefs.length,
        }
      : null,
    publishedBy: release.publishedBy ? String(release.publishedBy) : null,
    publishedAt: release.publishedAt,
  };
}

export async function publishCriteriaSet(userId: string, input: PublishInput) {
  const check = await checkCriteriaSetCandidate();
  if (check.baseReleaseId !== input.baseReleaseId || !sameRevisions(check.unitRevisions, input.unitRevisions)) {
    throw candidateChanged();
  }
  if (check.nothingToPublish) {
    throw AppError.conflict('Bộ tiêu chí không có thay đổi nào so với phiên bản đang áp dụng.', 'CRITERIA_SET_NOTHING_TO_PUBLISH');
  }
  if (!check.valid) {
    throw new AppError('Bộ tiêu chí còn lỗi nên chưa thể áp dụng.', 400, true, 'CRITERIA_SET_INVALID', {
      problems: check.problems,
      unverifiedRefs: check.unverifiedRefs,
    });
  }
  if (!check.testRun.satisfied) {
    throw AppError.conflict(
      'Bản nháp có sửa câu lệnh trích xuất cho AI. Vui lòng chạy thử bản nháp trên một hợp đồng mẫu trước khi áp dụng.',
      'CRITERIA_SET_TEST_RUN_REQUIRED',
      { promptChanges: check.testRun.promptChanges },
    );
  }

  const version = await nextVersion();
  const release = await mongoose.connection.transaction(async (session) => {
    const { units, bundle, unitRevisions } = await loadCandidate(session);
    if (!sameRevisions(unitRevisions, input.unitRevisions)) throw candidateChanged();
    const superseded = await CriteriaSetReleaseModel.updateOne(
      { _id: input.baseReleaseId, status: 'active' },
      { $set: { status: 'superseded' } },
      { session },
    );
    if (superseded.modifiedCount === 0) throw candidateChanged();
    const [created] = await CriteriaSetReleaseModel.create(
      [
        {
          version,
          status: 'active',
          definitionJson: JSON.stringify(bundle),
          notes: input.notes ?? '',
          stats: check.stats,
          verification: {
            checkedAt: new Date(),
            trigger: 'publish',
            legalRefs: check.stats.legalRefs,
            verifiedLegalRefs: check.stats.verifiedLegalRefs,
            unverifiedRefs: check.unverifiedRefs,
          },
          unitRevisions: unitRevisions.map((entry) => ({ unitId: entry.unitId, revision: entry.revision })),
          publishedBy: userId,
          publishedAt: new Date(),
        },
      ],
      { session },
    );
    for (const unit of units) {
      const updated = await CriteriaSetUnitModel.updateOne(
        { _id: unit._id, revision: unit.revision },
        { $set: { publishedJson: unit.draftJson, hasUnpublishedChanges: false } },
        { session },
      );
      if (updated.matchedCount === 0) throw candidateChanged();
    }
    await CriteriaSetUnitModel.updateMany({ status: 'retired' }, { $set: { hasUnpublishedChanges: false } }, { session });
    return created;
  });

  return { release: releaseSummary(release), changes: check.changes };
}

export async function listCriteriaSetReleases() {
  const releases = await CriteriaSetReleaseModel.find().sort({ publishedAt: -1, _id: -1 }).lean();
  return releases.map(releaseSummary);
}

export async function getCriteriaSetReleaseDetail(id: string) {
  const release = await CriteriaSetReleaseModel.findById(id).lean();
  if (!release) throw AppError.notFound('Không tìm thấy phiên bản bộ tiêu chí.');
  const previous = await CriteriaSetReleaseModel.findOne({
    $or: [{ publishedAt: { $lt: release.publishedAt } }, { publishedAt: release.publishedAt, _id: { $lt: release._id } }],
  })
    .sort({ publishedAt: -1, _id: -1 })
    .select('_id version')
    .lean();
  const [current, before] = await Promise.all([
    getCriteriaSetRelease(String(release._id)),
    previous ? getCriteriaSetRelease(String(previous._id)) : Promise.resolve(null),
  ]);
  return {
    ...releaseSummary(release),
    previousVersion: previous?.version ?? null,
    changes: diffBundles(before?.bundle ?? null, current.bundle),
  };
}

function unitContentIn(bundle: CriteriaSetBundle, unit: UnitDoc): string | null {
  if (unit.kind === 'facts') return JSON.stringify(bundle.facts);
  const found =
    unit.kind === 'contract'
      ? bundle.contractCriteriaSets.find((criteriaSet) => criteriaSet.contractType === unit.key)
      : bundle.clauseCriteriaSets.find((criteriaSet) => (criteriaSet.clauseTypes as string[]).includes(unit.key));
  return found ? JSON.stringify(found) : null;
}

export async function activateCriteriaSetRelease(id: string) {
  const target = await CriteriaSetReleaseModel.findById(id).lean();
  if (!target) throw AppError.notFound('Không tìm thấy phiên bản bộ tiêu chí.');
  if (target.status === 'active') {
    throw AppError.conflict('Phiên bản này đang được áp dụng.', 'CRITERIA_SET_RELEASE_ACTIVE');
  }
  const registry = await getCriteriaSetRelease(id);
  const inspection = await inspectBundle(registry.bundle);
  if (inspection.problems.length > 0 || inspection.unverifiedRefs.length > 0) {
    throw AppError.conflict('Phiên bản này không còn hợp lệ với dữ liệu hiện tại nên không thể áp dụng lại.', 'CRITERIA_SET_RELEASE_INVALID', {
      problems: inspection.problems,
      unverifiedRefs: inspection.unverifiedRefs,
    });
  }

  const previous = await mongoose.connection.transaction(async (session) => {
    const current = await CriteriaSetReleaseModel.findOneAndUpdate(
      { status: 'active' },
      { $set: { status: 'superseded' } },
      { session },
    ).select('_id version');
    const activated = await CriteriaSetReleaseModel.updateOne(
      { _id: id, status: 'superseded' },
      {
        $set: {
          status: 'active',
          verification: {
            checkedAt: new Date(),
            trigger: 'activate',
            legalRefs: inspection.stats.legalRefs,
            verifiedLegalRefs: inspection.stats.verifiedLegalRefs,
            unverifiedRefs: inspection.unverifiedRefs,
          },
        },
      },
      { session },
    );
    if (activated.modifiedCount === 0) throw AppError.conflict('Phiên bản vừa thay đổi trạng thái. Vui lòng tải lại.', 'CRITERIA_SET_RELEASE_CHANGED');
    const included = new Set(target.unitRevisions.map((entry) => String(entry.unitId)));
    const units = await CriteriaSetUnitModel.find().session(session);
    for (const unit of units) {
      const inRelease = included.has(unit.id as string);
      const publishedJson = inRelease ? (unitContentIn(registry.bundle, unit) ?? unit.publishedJson) : unit.publishedJson;
      await CriteriaSetUnitModel.updateOne(
        { _id: unit._id },
        {
          $set: {
            publishedJson,
            hasUnpublishedChanges: hasPendingChanges({ status: unit.status, draftJson: unit.draftJson, publishedJson }, inRelease),
          },
        },
        { session },
      );
    }
    return current;
  });

  return {
    release: releaseSummary({ ...target, status: 'active' }),
    previousRelease: previous ? { id: String(previous._id), version: previous.version } : null,
  };
}
