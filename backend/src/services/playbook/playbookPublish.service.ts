import mongoose, { HydratedDocument } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ContractProfileModel } from '../../models/contractProfile.model';
import { PlaybookRelease, PlaybookReleaseModel } from '../../models/playbookRelease.model';
import { PlaybookUnit, PlaybookUnitModel } from '../../models/playbookUnit.model';
import {
  ArticleRefResult,
  bundleArticleRefs,
  findPlaybookProblems,
  PlaybookProfile,
  verifyPlaybookArticleRefs,
} from './playbook.service';
import { getActivePlaybook, getPlaybookRelease, hasPendingChanges, releaseStatsOf } from './playbookRelease.service';
import {
  ClausePlaybook,
  ContractPlaybook,
  FactDefinition,
  PlaybookBundle,
  playbookBundleSchema,
  PlaybookCheck,
} from './playbookSchema';

type UnitDoc = HydratedDocument<PlaybookUnit>;

export interface UnitRevision {
  unitId: string;
  revision: number;
}

export interface PublishInput {
  baseReleaseId: string;
  unitRevisions: UnitRevision[];
  notes?: string;
}

const KIND_ORDER: Record<string, number> = { facts: 0, contract: 1, clause: 2 };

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

const playbookKey = (playbook: ClausePlaybook | ContractPlaybook) =>
  'contractType' in playbook ? `contract:${playbook.contractType}` : `clause:${[...playbook.clauseTypes].sort().join('/')}`;

const checksOf = (bundle: PlaybookBundle) =>
  [...bundle.clausePlaybooks, ...bundle.contractPlaybooks].flatMap((playbook) => playbook.checks);

const changedParts = (before: object, after: object) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => JSON.stringify((before as Record<string, unknown>)[key]) !== JSON.stringify((after as Record<string, unknown>)[key]),
  );

export function diffBundles(before: PlaybookBundle | null, after: PlaybookBundle) {
  const facts = diffBy(before?.facts ?? [], after.facts, (fact) => fact.code);
  const playbooks = diffBy<ClausePlaybook | ContractPlaybook>(
    before ? [...before.clausePlaybooks, ...before.contractPlaybooks] : [],
    [...after.clausePlaybooks, ...after.contractPlaybooks],
    playbookKey,
  );
  const checks = diffBy<PlaybookCheck>(before ? checksOf(before) : [], checksOf(after), (check) => check.code);
  const brief = (check: PlaybookCheck) => ({ code: check.code, title: check.title });
  const playbookBrief = (playbook: ClausePlaybook | ContractPlaybook) => ({ key: playbookKey(playbook), title: playbook.title });
  const factBrief = (fact: FactDefinition) => ({ code: fact.code, label: fact.label });
  const result = {
    facts: {
      added: facts.added.map(factBrief),
      removed: facts.removed.map(factBrief),
      changed: facts.changed.map(({ before: old, after: next }) => ({ ...factBrief(next), parts: changedParts(old, next) })),
    },
    playbooks: {
      added: playbooks.added.map(playbookBrief),
      removed: playbooks.removed.map(playbookBrief),
      changed: playbooks.changed.map(({ after: next }) => playbookBrief(next)),
    },
    checks: {
      added: checks.added.map(brief),
      removed: checks.removed.map(brief),
      changed: checks.changed.map(({ before: old, after: next }) => ({ ...brief(next), parts: changedParts(old, next) })),
    },
  };
  const empty = [result.facts, result.playbooks, result.checks].every((group) =>
    Object.values(group).every((items) => items.length === 0),
  );
  return { ...result, empty };
}

async function playbookProfiles(): Promise<PlaybookProfile[]> {
  const profiles = await ContractProfileModel.find().select('code clauseCategories parties').lean();
  return profiles.map((profile) => ({
    code: profile.code,
    clauseCategories: profile.clauseCategories,
    parties: profile.parties.map((party) => ({ code: party.code })),
  }));
}

async function loadCandidate(session?: mongoose.ClientSession) {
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

const briefRef = ({ checkCode, ref, status }: ArticleRefResult) => ({
  checkCode,
  sourceCode: ref.sourceCode,
  article: ref.article,
  clause: ref.clause,
  verifyText: ref.verifyText,
  status,
});

async function inspectBundle(bundle: PlaybookBundle) {
  const parsed = playbookBundleSchema.safeParse(bundle);
  if (!parsed.success) {
    return {
      problems: parsed.error.issues.slice(0, 50).map((issue) => `${issue.path.join('.')}: ${issue.message}`),
      unverifiedRefs: [],
      stats: releaseStatsOf(bundle, []),
    };
  }
  const problems = findPlaybookProblems(parsed.data, await playbookProfiles());
  const verification = await verifyPlaybookArticleRefs(bundleArticleRefs(parsed.data));
  return {
    problems,
    unverifiedRefs: verification.filter((result) => result.status !== 'verified').map(briefRef),
    stats: releaseStatsOf(parsed.data, verification),
  };
}

export async function checkPlaybookCandidate() {
  const [{ units, bundle, unitRevisions }, active] = await Promise.all([loadCandidate(), getActivePlaybook()]);
  const inspection = await inspectBundle(bundle);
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
  };
}

async function nextVersion() {
  const versions = await PlaybookReleaseModel.find().select('version').lean();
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
    'PLAYBOOK_CANDIDATE_CHANGED',
  );

function releaseSummary(release: HydratedDocument<PlaybookRelease> | (PlaybookRelease & { _id: unknown })) {
  return {
    id: String(release._id),
    version: release.version,
    status: release.status,
    notes: release.notes,
    stats: release.stats,
    units: release.unitRevisions.length,
    publishedBy: release.publishedBy ? String(release.publishedBy) : null,
    publishedAt: release.publishedAt,
  };
}

export async function publishPlaybook(userId: string, input: PublishInput) {
  const check = await checkPlaybookCandidate();
  if (check.baseReleaseId !== input.baseReleaseId || !sameRevisions(check.unitRevisions, input.unitRevisions)) {
    throw candidateChanged();
  }
  if (check.nothingToPublish) {
    throw AppError.conflict('Bộ tiêu chí không có thay đổi nào so với phiên bản đang áp dụng.', 'PLAYBOOK_NOTHING_TO_PUBLISH');
  }
  if (!check.valid) {
    throw new AppError('Bộ tiêu chí còn lỗi nên chưa thể áp dụng.', 400, true, 'PLAYBOOK_INVALID', {
      problems: check.problems,
      unverifiedRefs: check.unverifiedRefs,
    });
  }

  const version = await nextVersion();
  const release = await mongoose.connection.transaction(async (session) => {
    const { units, bundle, unitRevisions } = await loadCandidate(session);
    if (!sameRevisions(unitRevisions, input.unitRevisions)) throw candidateChanged();
    const superseded = await PlaybookReleaseModel.updateOne(
      { _id: input.baseReleaseId, status: 'active' },
      { $set: { status: 'superseded' } },
      { session },
    );
    if (superseded.modifiedCount === 0) throw candidateChanged();
    const [created] = await PlaybookReleaseModel.create(
      [
        {
          version,
          status: 'active',
          definitionJson: JSON.stringify(bundle),
          notes: input.notes ?? '',
          stats: check.stats,
          unitRevisions: unitRevisions.map((entry) => ({ unitId: entry.unitId, revision: entry.revision })),
          publishedBy: userId,
          publishedAt: new Date(),
        },
      ],
      { session },
    );
    for (const unit of units) {
      const updated = await PlaybookUnitModel.updateOne(
        { _id: unit._id, revision: unit.revision },
        { $set: { publishedJson: unit.draftJson, hasUnpublishedChanges: false } },
        { session },
      );
      if (updated.matchedCount === 0) throw candidateChanged();
    }
    await PlaybookUnitModel.updateMany({ status: 'retired' }, { $set: { hasUnpublishedChanges: false } }, { session });
    return created;
  });

  return { release: releaseSummary(release), changes: check.changes };
}

export async function listPlaybookReleases() {
  const releases = await PlaybookReleaseModel.find().sort({ publishedAt: -1, _id: -1 }).lean();
  return releases.map(releaseSummary);
}

export async function getPlaybookReleaseDetail(id: string) {
  const release = await PlaybookReleaseModel.findById(id).lean();
  if (!release) throw AppError.notFound('Không tìm thấy phiên bản bộ tiêu chí.');
  const previous = await PlaybookReleaseModel.findOne({
    $or: [{ publishedAt: { $lt: release.publishedAt } }, { publishedAt: release.publishedAt, _id: { $lt: release._id } }],
  })
    .sort({ publishedAt: -1, _id: -1 })
    .select('_id version')
    .lean();
  const [current, before] = await Promise.all([
    getPlaybookRelease(String(release._id)),
    previous ? getPlaybookRelease(String(previous._id)) : Promise.resolve(null),
  ]);
  return {
    ...releaseSummary(release),
    previousVersion: previous?.version ?? null,
    changes: diffBundles(before?.bundle ?? null, current.bundle),
  };
}

function unitContentIn(bundle: PlaybookBundle, unit: UnitDoc): string | null {
  if (unit.kind === 'facts') return JSON.stringify(bundle.facts);
  const found =
    unit.kind === 'contract'
      ? bundle.contractPlaybooks.find((playbook) => playbook.contractType === unit.key)
      : bundle.clausePlaybooks.find((playbook) => (playbook.clauseTypes as string[]).includes(unit.key));
  return found ? JSON.stringify(found) : null;
}

export async function activatePlaybookRelease(id: string) {
  const target = await PlaybookReleaseModel.findById(id).lean();
  if (!target) throw AppError.notFound('Không tìm thấy phiên bản bộ tiêu chí.');
  if (target.status === 'active') {
    throw AppError.conflict('Phiên bản này đang được áp dụng.', 'PLAYBOOK_RELEASE_ACTIVE');
  }
  const registry = await getPlaybookRelease(id);
  const inspection = await inspectBundle(registry.bundle);
  if (inspection.problems.length > 0 || inspection.unverifiedRefs.length > 0) {
    throw AppError.conflict('Phiên bản này không còn hợp lệ với dữ liệu hiện tại nên không thể áp dụng lại.', 'PLAYBOOK_RELEASE_INVALID', {
      problems: inspection.problems,
      unverifiedRefs: inspection.unverifiedRefs,
    });
  }

  const previous = await mongoose.connection.transaction(async (session) => {
    const current = await PlaybookReleaseModel.findOneAndUpdate(
      { status: 'active' },
      { $set: { status: 'superseded' } },
      { session },
    ).select('_id version');
    const activated = await PlaybookReleaseModel.updateOne({ _id: id, status: 'superseded' }, { $set: { status: 'active' } }, { session });
    if (activated.modifiedCount === 0) throw AppError.conflict('Phiên bản vừa thay đổi trạng thái. Vui lòng tải lại.', 'PLAYBOOK_RELEASE_CHANGED');
    const included = new Set(target.unitRevisions.map((entry) => String(entry.unitId)));
    const units = await PlaybookUnitModel.find().session(session);
    for (const unit of units) {
      const inRelease = included.has(unit.id as string);
      const publishedJson = inRelease ? (unitContentIn(registry.bundle, unit) ?? unit.publishedJson) : unit.publishedJson;
      await PlaybookUnitModel.updateOne(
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
