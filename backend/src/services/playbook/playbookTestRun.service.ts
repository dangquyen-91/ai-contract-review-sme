import { createHash } from 'crypto';
import { HydratedDocument } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ContractProfileModel } from '../../models/contractProfile.model';
import { DEFAULT_INDUSTRIES } from '../contract/contractProfile.data';
import { PlaybookTestRun, PlaybookTestRunModel } from '../../models/playbookTestRun.model';
import { deleteContractFile, StoredFile, uploadPrivateFile } from '../contract/storage.service';
import { findPlaybookProblems } from './playbook.service';
import { loadCandidate, playbookKey, playbookProfiles } from './playbookCandidate.service';
import { getActivePlaybook } from './playbookRelease.service';
import { PlaybookBundle } from './playbookSchema';

export const TEST_RUN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DAILY_TEST_RUN_LIMIT = 20;
const TEST_RUN_FOLDER = 'playbook-test-runs';

type TestRunDoc = HydratedDocument<PlaybookTestRun>;

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');


function promptsOf(bundle: PlaybookBundle) {
  return {
    facts: new Map(bundle.facts.map((fact) => [fact.code, fact.extraction])),
    fields: new Map(
      [...bundle.clausePlaybooks, ...bundle.contractPlaybooks].flatMap((playbook) =>
        playbook.fields.map((field) => [`${playbookKey(playbook)}.${field.key}`, field.extraction] as const),
      ),
    ),
  };
}

export function promptFingerprintOf(bundle: PlaybookBundle) {
  const { facts, fields } = promptsOf(bundle);
  return hash({ facts: [...facts.entries()].sort(), fields: [...fields.entries()].sort() });
}

export const candidateFingerprintOf = (bundle: PlaybookBundle) => hash(bundle);

export function promptChanges(candidate: PlaybookBundle, active: PlaybookBundle) {
  const next = promptsOf(candidate);
  const current = promptsOf(active);
  const changed = (after: Map<string, string>, before: Map<string, string>) =>
    [...after.entries()].filter(([key, prompt]) => before.get(key) !== prompt).map(([key]) => key);
  return { facts: changed(next.facts, current.facts), fields: changed(next.fields, current.fields) };
}

export async function testRunRequirement(candidate: PlaybookBundle, active: PlaybookBundle) {
  const changes = promptChanges(candidate, active);
  const required = changes.facts.length + changes.fields.length > 0;
  const fingerprint = promptFingerprintOf(candidate);
  const run = required
    ? await PlaybookTestRunModel.findOne({ promptFingerprint: fingerprint, status: 'completed' }).sort({ finishedAt: -1 }).select('_id finishedAt')
    : null;
  return {
    required,
    satisfied: !required || Boolean(run),
    promptFingerprint: fingerprint,
    testRunId: run ? String(run._id) : null,
    promptChanges: changes,
  };
}

export interface CreateTestRunInput {
  contractType: string;
  ourParty?: string;
  industry?: string;
  file?: { buffer: Buffer; originalname: string; mimetype: string };
  sourceRunId?: string;
}

async function assertProfile(contractType: string, ourParty?: string) {
  const profile = await ContractProfileModel.findOne({ code: contractType }).select('parties').lean();
  if (!profile) throw AppError.badRequest(`Loại hợp đồng "${contractType}" không tồn tại.`, 'PLAYBOOK_CONTRACT_TYPE_UNKNOWN');
  if (ourParty && !profile.parties.some((party) => party.code === ourParty)) {
    throw AppError.badRequest(`Bên "${ourParty}" không thuộc loại hợp đồng này.`, 'PLAYBOOK_TEST_RUN_PARTY_UNKNOWN');
  }
}

async function assertDailyLimit(userId: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const count = await PlaybookTestRunModel.countDocuments({ createdBy: userId, createdAt: { $gte: since } });
  if (count >= DAILY_TEST_RUN_LIMIT) {
    throw new AppError(
      `Mỗi ngày chỉ được chạy thử tối đa ${DAILY_TEST_RUN_LIMIT} lần. Vui lòng thử lại sau.`,
      429,
      true,
      'PLAYBOOK_TEST_RUN_LIMIT',
    );
  }
}

export async function createTestRun(
  userId: string,
  input: CreateTestRunInput,
  enqueue: (runId: string) => Promise<unknown>,
) {
  if (Boolean(input.file) === Boolean(input.sourceRunId)) {
    throw AppError.badRequest('Vui lòng tải lên một tệp hợp đồng hoặc chọn một lần chạy thử trước đó.', 'PLAYBOOK_TEST_RUN_SOURCE');
  }
  await assertProfile(input.contractType, input.ourParty);
  if (input.industry && !DEFAULT_INDUSTRIES.some((industry) => industry.code === input.industry)) {
    throw AppError.badRequest(`Ngành "${input.industry}" không có trong danh mục.`, 'PLAYBOOK_TEST_RUN_INDUSTRY_UNKNOWN');
  }
  await assertDailyLimit(userId);

  const [{ bundle }, active, profiles] = await Promise.all([loadCandidate(), getActivePlaybook(), playbookProfiles()]);
  const problems = findPlaybookProblems(bundle, profiles);
  if (problems.length > 0) {
    throw new AppError('Bản nháp còn lỗi nên chưa thể chạy thử.', 400, true, 'PLAYBOOK_INVALID', { problems });
  }

  let source: { fileName: string; mimeType: string; extractedText?: string; clausesJson?: string } | null = null;
  if (input.sourceRunId) {
    const previous = await PlaybookTestRunModel.findById(input.sourceRunId).select('+extractedText +clausesJson');
    if (!previous?.extractedText) {
      throw AppError.badRequest('Lần chạy thử trước chưa đọc được nội dung hợp đồng.', 'PLAYBOOK_TEST_RUN_SOURCE');
    }
    source = {
      fileName: previous.fileName,
      mimeType: previous.mimeType,
      extractedText: previous.extractedText,
      clausesJson: previous.contractType === input.contractType ? (previous.clausesJson ?? undefined) : undefined,
    };
  }

  let sourceFile: StoredFile | undefined;
  if (input.file) {
    sourceFile = await uploadPrivateFile(input.file.buffer, TEST_RUN_FOLDER, input.file.originalname);
  }

  const run = await PlaybookTestRunModel.create({
    createdBy: userId,
    fileName: source?.fileName ?? input.file!.originalname,
    mimeType: source?.mimeType ?? input.file!.mimetype,
    sourceFile,
    sourceRunId: input.sourceRunId,
    contractType: input.contractType,
    ourParty: input.ourParty,
    industry: input.industry,
    baseReleaseId: active.releaseId,
    baseVersion: active.version,
    candidateFingerprint: candidateFingerprintOf(bundle),
    promptFingerprint: promptFingerprintOf(bundle),
    candidateJson: JSON.stringify(bundle),
    extractedText: source?.extractedText,
    clausesJson: source?.clausesJson,
    expiresAt: new Date(Date.now() + TEST_RUN_TTL_MS),
  });

  try {
    await enqueue(run.id);
  } catch (err) {
    await PlaybookTestRunModel.deleteOne({ _id: run._id });
    if (sourceFile) await deleteContractFile(sourceFile).catch(() => undefined);
    throw err;
  }
  return testRunSummary(run);
}

export function testRunSummary(run: TestRunDoc | (PlaybookTestRun & { _id: unknown })) {
  return {
    id: String(run._id),
    status: run.status,
    stage: run.stage ?? null,
    error: run.error ?? null,
    fileName: run.fileName,
    contractType: run.contractType,
    ourParty: run.ourParty ?? null,
    industry: run.industry ?? null,
    baseReleaseId: String(run.baseReleaseId),
    baseVersion: run.baseVersion,
    promptFingerprint: run.promptFingerprint,
    sourceRunId: run.sourceRunId ? String(run.sourceRunId) : null,
    summary: run.summary ?? null,
    createdBy: String(run.createdBy),
    createdAt: (run as { createdAt?: Date }).createdAt ?? null,
    startedAt: run.startedAt ?? null,
    finishedAt: run.finishedAt ?? null,
    expiresAt: run.expiresAt,
  };
}

export async function listTestRuns() {
  const runs = await PlaybookTestRunModel.find().sort({ createdAt: -1 }).limit(50);
  return runs.map(testRunSummary);
}

export async function getTestRun(id: string) {
  const run = await PlaybookTestRunModel.findById(id).select('+resultJson +extractedText');
  if (!run) throw AppError.notFound('Không tìm thấy lần chạy thử.');
  const [candidate, active] = await Promise.all([loadCandidate(), getActivePlaybook()]);
  return {
    ...testRunSummary(run),
    matchesCurrentDraft: run.candidateFingerprint === candidateFingerprintOf(candidate.bundle),
    matchesCurrentPrompts: run.promptFingerprint === promptFingerprintOf(candidate.bundle),
    baseIsActive: String(run.baseReleaseId) === active.releaseId,
    canReuseText: Boolean(run.extractedText),
    result: run.resultJson ? JSON.parse(run.resultJson) : null,
  };
}
