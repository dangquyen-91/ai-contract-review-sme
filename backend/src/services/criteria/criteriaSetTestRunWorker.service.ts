import { Job, Queue } from 'bullmq';
import { addJobWithTimeout, createQueue, createWorker } from '../../config/queue';
import { logger } from '../../config/logger';
import { ClauseCategory } from '../../models/clauseTypeTaxonomy.model';
import { CRITERIA_SET_TEST_RUN_STAGES, CriteriaSetTestRunModel } from '../../models/criteriaSetTestRun.model';
import { withAiFeature } from '../ai/aiUsage.service';
import { createRedactor, Redactor } from '../ai/redaction.service';
import { segmentContractClauses } from '../analysis/clauseSegmentation.service';
import { getTaxonomyByCodes } from '../analysis/clauseTypeTaxonomy.service';
import { buildReviewContext, ReviewContext } from '../contract/contractProfile.service';
import { deleteContractFile, downloadContractFile, StoredFile } from '../contract/storage.service';
import { extractContractText } from '../contract/textExtraction.service';
import { collectContractEvidence, ContractEvidence, EvidenceClause } from './criteriaSetEvidence.service';
import { evaluateContract, CriteriaSetEvaluation } from './criteriaSetEvaluation.service';
import { createCriteriaSetRegistry, CriteriaSetRegistry } from './criteriaSetRegistry';
import { getCriteriaSetRelease } from './criteriaSetRelease.service';
import { ClauseCriteriaSet, ContractCriteriaSet, CriteriaSetBundle, criteriaSetBundleSchema } from './criteriaSetSchema';
import { criteriaSetKey } from './criteriaSetCandidate.service';
import { factsUsedByCheck, fieldsUsedBy } from './criteriaSet.service';
import { reviewErrorCodeOf } from '../review/reviewErrors';

const TEST_RUN_QUEUE = 'criteria-set-test-run';
const TEST_RUN_TIMEOUT_MS = 20 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const OVERLOADED_RETRYING = 'AI đang quá tải; hệ thống sẽ tự chạy lại sau ít phút.';
const OVERLOADED_FAILED = 'AI đang quá tải nên chưa chạy thử được. Vui lòng chạy lại sau ít phút.';

interface TestRunJobData {
  runId: string;
}

interface StoredClause {
  index: number;
  title?: string;
  text: string;
  startOffset: number;
  category: ClauseCategory;
}

let queue: Queue<TestRunJobData> | undefined;
const getQueue = () => (queue ??= createQueue<TestRunJobData>(TEST_RUN_QUEUE));

export function enqueueTestRun(runId: string) {
  return addJobWithTimeout(getQueue(), 'test-run', { runId }, {
    jobId: runId,
    attempts: MAX_ATTEMPTS,
    backoff: { type: 'exponential', delay: 20000 },
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 24 * 3600 },
  });
}

const setStage = (runId: string, stage: (typeof CRITERIA_SET_TEST_RUN_STAGES)[number]) =>
  CriteriaSetTestRunModel.updateOne({ _id: runId }, { $set: { stage } });

async function readSourceText(runId: string, file: StoredFile, mimeType: string) {
  await setStage(runId, 'extracting');
  try {
    const extraction = await extractContractText(await downloadContractFile(file), mimeType);
    if (extraction.status !== 'completed' || !extraction.text) {
      throw new Error(extraction.error ?? 'Không đọc được nội dung hợp đồng.');
    }
    return extraction.text;
  } finally {
    await deleteContractFile(file).catch((err) =>
      logger.warn('Failed to delete a criteria set test run file', { runId, error: err instanceof Error ? err.message : String(err) }),
    );
    await CriteriaSetTestRunModel.updateOne({ _id: runId }, { $unset: { sourceFile: '' } });
  }
}

async function segment(runId: string, text: string, context: ReviewContext, redactor: Redactor, signal: AbortSignal) {
  await setStage(runId, 'segmenting');
  const categories = getTaxonomyByCodes(context.clauseCategories);
  const clauses = await segmentContractClauses(text, {
    contractLabel: context.contractLabel,
    categories: categories.map(({ code, name, description }) => ({ code, name, description })),
    redactor,
    signal,
  });
  return clauses.map(({ index, title, text: clauseText, startOffset, category }) => ({
    index,
    title,
    text: clauseText,
    startOffset,
    category,
  }));
}

function describeSide(registry: CriteriaSetRegistry, label: string, evaluation: CriteriaSetEvaluation, facts: Record<string, unknown>) {
  return {
    version: label,
    coverage: evaluation.coverage,
    results: evaluation.results.map((result) => ({
      code: result.code,
      title: result.title,
      group: result.group,
      outcome: result.outcome,
      label: result.label ?? null,
      clauseIndex: result.clauseIndex ?? null,
      observed: result.observed ?? null,
      limit: result.limit ?? null,
      vagueTerm: result.vagueTerm ?? null,
      reason: result.reason ?? null,
      evidence: result.evidence.map((field) => ({
        key: field.key,
        label: registry.fieldLabel(field.key) ?? field.key,
        state: field.state,
        value: field.value ?? null,
        quote: field.quote ?? null,
        clauseIndex: field.clauseIndex ?? null,
      })),
    })),
    facts: Object.values(facts).map((fact) => {
      const { fact: code, value, quote } = fact as { fact: string; value: boolean | 'unknown'; quote?: string };
      return { code, label: registry.fact(code)?.label ?? code, value, quote: quote ?? null };
    }),
  };
}

async function scoreWith(
  registry: CriteriaSetRegistry,
  label: string,
  context: ReviewContext,
  clauses: EvidenceClause[],
  evidence: ContractEvidence,
) {
  const evaluation = await evaluateContract({
    contractType: context.profileCode,
    industry: context.industryCode,
    userParty: context.partyCode,
    clauses,
    evidence,
    criteriaSet: registry,
  });
  return describeSide(registry, label, evaluation, evidence.facts);
}

async function evaluateWith(
  registry: CriteriaSetRegistry,
  label: string,
  context: ReviewContext,
  clauses: EvidenceClause[],
  redactor: Redactor,
  signal: AbortSignal,
) {
  const evidence = await collectContractEvidence({ context, clauses, redactor, criteriaSet: registry, signal });
  return scoreWith(registry, label, context, clauses, evidence);
}

const withoutChecks = (criteriaSet: ClauseCriteriaSet | ContractCriteriaSet) =>
  JSON.stringify({ ...criteriaSet, checks: undefined, requiredContent: undefined });

const criteriaSetsOf = (bundle: CriteriaSetBundle) => [...bundle.clauseCriteriaSets, ...bundle.contractCriteriaSets];

export function canShareEvidence(candidate: CriteriaSetBundle, active: CriteriaSetBundle) {
  const facts = (bundle: CriteriaSetBundle) => JSON.stringify([...bundle.facts].sort((a, b) => a.code.localeCompare(b.code)));
  if (facts(candidate) !== facts(active)) return false;
  const shape = (bundle: CriteriaSetBundle) =>
    new Map(criteriaSetsOf(bundle).map((criteriaSet) => [criteriaSetKey(criteriaSet), withoutChecks(criteriaSet)]));
  const next = shape(candidate);
  const current = shape(active);
  return next.size === current.size && [...next].every(([key, value]) => current.get(key) === value);
}

function unionBundle(candidate: CriteriaSetBundle, active: CriteriaSetBundle): CriteriaSetBundle {
  const activeByKey = new Map(criteriaSetsOf(active).map((criteriaSet) => [criteriaSetKey(criteriaSet), criteriaSet]));
  const merge = <T extends ClauseCriteriaSet | ContractCriteriaSet>(criteriaSet: T): T => {
    const own = new Set(criteriaSet.checks.map((check) => JSON.stringify(check)));
    const extra = (activeByKey.get(criteriaSetKey(criteriaSet))?.checks ?? [])
      .filter((check) => !own.has(JSON.stringify(check)))
      .map((check) => ({ ...check, code: `${check.code}~active` }));
    return { ...criteriaSet, checks: [...criteriaSet.checks, ...extra] };
  };
  return {
    facts: candidate.facts,
    clauseCriteriaSets: candidate.clauseCriteriaSets.map(merge),
    contractCriteriaSets: candidate.contractCriteriaSets.map(merge),
  };
}

function evidenceFor(registry: CriteriaSetRegistry, evidence: ContractEvidence): ContractEvidence {
  return {
    ...evidence,
    criteriaSets: evidence.criteriaSets.flatMap((group) => {
      const own = registry.clauseCriteriaSets.find((criteriaSet) => criteriaSetKey(criteriaSet) === criteriaSetKey(group.criteriaSet));
      return own ? [{ ...group, criteriaSet: own }] : [];
    }),
  };
}

type Side = ReturnType<typeof describeSide>;

type DifferenceCause = 'draft_change' | 'ai_variance';

function ownerOf(registry: CriteriaSetRegistry, code: string): ClauseCriteriaSet | ContractCriteriaSet | undefined {
  return registry.clauseCriteriaSetOfCheck(code) ?? registry.contractCriteriaSets.find((criteriaSet) => criteriaSet.checks.some((check) => check.code === code));
}

function causeExplainer(candidateRegistry: CriteriaSetRegistry, activeRegistry: CriteriaSetRegistry) {
  const changedFacts = new Set(
    candidateRegistry.bundle.facts
      .filter((fact) => JSON.stringify(fact) !== JSON.stringify(activeRegistry.fact(fact.code)))
      .map((fact) => fact.code),
  );
  const factCause = (code: string): DifferenceCause => (changedFacts.has(code) ? 'draft_change' : 'ai_variance');
  const checkCause = (code: string): DifferenceCause => {
    const next = candidateRegistry.checks.find((check) => check.code === code);
    const previous = activeRegistry.checks.find((check) => check.code === code);
    if (!next || !previous || JSON.stringify(next) !== JSON.stringify(previous)) return 'draft_change';
    const nextOwner = ownerOf(candidateRegistry, code);
    const previousOwner = ownerOf(activeRegistry, code);
    const fieldChanged = fieldsUsedBy(next.test).some(({ field }) => {
      const after = nextOwner?.fields.find((entry) => entry.key === field);
      const before = previousOwner?.fields.find((entry) => entry.key === field);
      return JSON.stringify(after) !== JSON.stringify(before);
    });
    if (fieldChanged || factsUsedByCheck(next).some((fact) => changedFacts.has(fact))) return 'draft_change';
    return 'ai_variance';
  };
  return { checkCause, factCause };
}

function compareSides(candidate: Side, active: Side, explain: ReturnType<typeof causeExplainer>) {
  const outcomes = (side: Side) => new Map(side.results.map((result) => [result.code, result]));
  const next = outcomes(candidate);
  const current = outcomes(active);
  const checks = [...new Set([...next.keys(), ...current.keys()])]
    .filter((code) => next.get(code)?.outcome !== current.get(code)?.outcome)
    .map((code) => ({
      code,
      title: (next.get(code) ?? current.get(code))!.title,
      candidate: next.get(code)?.outcome ?? null,
      active: current.get(code)?.outcome ?? null,
      cause: explain.checkCause(code),
    }));
  const factValues = (side: Side) => new Map(side.facts.map((fact) => [fact.code, fact]));
  const nextFacts = factValues(candidate);
  const currentFacts = factValues(active);
  const facts = [...new Set([...nextFacts.keys(), ...currentFacts.keys()])]
    .filter((code) => nextFacts.get(code)?.value !== currentFacts.get(code)?.value)
    .map((code) => ({
      code,
      label: (nextFacts.get(code) ?? currentFacts.get(code))!.label,
      candidate: nextFacts.get(code)?.value ?? null,
      active: currentFacts.get(code)?.value ?? null,
      cause: explain.factCause(code),
    }));
  return { checks, facts };
}

async function processTestRun(job: Job<TestRunJobData>) {
  const { runId } = job.data;
  const run = await CriteriaSetTestRunModel.findById(runId).select('+candidateJson +extractedText +clausesJson');
  if (!run || run.status !== 'queued') return;
  const signal = AbortSignal.timeout(TEST_RUN_TIMEOUT_MS);
  await CriteriaSetTestRunModel.updateOne({ _id: runId }, { $set: { status: 'running', startedAt: new Date() } });
  try {
    let text = run.extractedText ?? '';
    if (!text) {
      if (!run.sourceFile) throw new Error('Lần chạy thử không có tệp hợp đồng.');
      text = await readSourceText(runId, run.sourceFile as StoredFile, run.mimeType);
      await CriteriaSetTestRunModel.updateOne({ _id: runId }, { $set: { extractedText: text } });
    }

    const context = await buildReviewContext({ type: run.contractType, ourParty: run.ourParty ?? null, industry: run.industry ?? null });
    const redactor = createRedactor(text, context.redactionPolicy);
    let clauses = run.clausesJson ? (JSON.parse(run.clausesJson) as StoredClause[]) : null;
    if (!clauses) {
      clauses = await segment(runId, text, context, redactor, signal);
      await CriteriaSetTestRunModel.updateOne({ _id: runId }, { $set: { clausesJson: JSON.stringify(clauses) } });
    }
    const evidenceClauses: EvidenceClause[] = clauses.map((clause) => ({
      index: clause.index,
      text: clause.text,
      startOffset: clause.startOffset,
      clauseTypes: [clause.category],
    }));

    const candidateBundle = criteriaSetBundleSchema.parse(JSON.parse(run.candidateJson));
    const candidateRegistry = createCriteriaSetRegistry(candidateBundle, { releaseId: 'candidate', version: 'candidate' });
    const activeRegistry = await getCriteriaSetRelease(String(run.baseReleaseId));
    const evidenceMode = canShareEvidence(candidateBundle, activeRegistry.bundle) ? 'shared' : 'separate';

    let candidate: Side;
    let active: Side;
    if (evidenceMode === 'shared') {
      await setStage(runId, 'collecting_evidence');
      const unionRegistry = createCriteriaSetRegistry(unionBundle(candidateBundle, activeRegistry.bundle), {
        releaseId: 'union',
        version: 'union',
      });
      const evidence = await collectContractEvidence({ context, clauses: evidenceClauses, redactor, criteriaSet: unionRegistry, signal });
      await setStage(runId, 'evaluating_candidate');
      candidate = await scoreWith(candidateRegistry, 'Bản nháp', context, evidenceClauses, evidenceFor(candidateRegistry, evidence));
      await setStage(runId, 'evaluating_active');
      active = await scoreWith(activeRegistry, activeRegistry.version, context, evidenceClauses, evidenceFor(activeRegistry, evidence));
    } else {
      await setStage(runId, 'evaluating_candidate');
      candidate = await evaluateWith(candidateRegistry, 'Bản nháp', context, evidenceClauses, redactor, signal);
      await setStage(runId, 'evaluating_active');
      active = await evaluateWith(activeRegistry, activeRegistry.version, context, evidenceClauses, redactor, signal);
    }
    const differences = compareSides(candidate, active, causeExplainer(candidateRegistry, activeRegistry));
    const countBy = (items: { cause: DifferenceCause }[], cause: DifferenceCause) => items.filter((item) => item.cause === cause).length;

    const result = {
      evidenceMode,
      clauses: clauses.map((clause) => ({ index: clause.index, title: clause.title ?? null, category: clause.category })),
      candidate,
      active,
      differences,
    };
    await CriteriaSetTestRunModel.updateOne(
      { _id: runId },
      {
        $set: {
          status: 'completed',
          finishedAt: new Date(),
          resultJson: JSON.stringify(result),
          summary: {
            evidenceMode,
            clauses: clauses.length,
            candidate: candidate.coverage,
            active: active.coverage,
            checkDifferences: differences.checks.length,
            draftChangeDifferences: countBy(differences.checks, 'draft_change') + countBy(differences.facts, 'draft_change'),
            aiVarianceDifferences: countBy(differences.checks, 'ai_variance') + countBy(differences.facts, 'ai_variance'),
            factDifferences: differences.facts.length,
          },
        },
        $unset: { stage: '', error: '' },
      },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const overloaded = reviewErrorCodeOf(err) === 'AI_OVERLOADED';
    const finalAttempt = !overloaded || job.attemptsMade + 1 >= MAX_ATTEMPTS;
    logger.warn('Criteria set test run attempt failed', { runId, attempt: job.attemptsMade + 1, finalAttempt, error: message });
    if (!finalAttempt) {
      await CriteriaSetTestRunModel.updateOne(
        { _id: runId },
        { $set: { status: 'queued', error: OVERLOADED_RETRYING }, $unset: { stage: '' } },
      );
      throw err;
    }
    await CriteriaSetTestRunModel.updateOne(
      { _id: runId },
      { $set: { status: 'failed', error: overloaded ? OVERLOADED_FAILED : message, finishedAt: new Date() }, $unset: { stage: '' } },
    );
  }
}

export function startCriteriaSetTestRunWorker() {
  return createWorker<TestRunJobData, void>(TEST_RUN_QUEUE, (job) => withAiFeature('content', () => processTestRun(job)), { concurrency: 1, lockDuration: 120000 });
}
