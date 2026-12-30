import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/ApiResponse';
import * as service from '../services/criteria/criteriaSetUnit.service';
import * as publishing from '../services/criteria/criteriaSetPublish.service';
import * as testRuns from '../services/criteria/criteriaSetTestRun.service';
import { enqueueTestRun } from '../services/criteria/criteriaSetTestRunWorker.service';
import * as legalCheck from '../services/criteria/criteriaSetLegalCheck.service';
import { renderCriteriaSetCatalog } from '../services/criteria/criteriaSetCatalog.service';
import { recordAudit, requestActor } from '../services/audit/audit.service';
import type { CriteriaSetUnitKind } from '../models/criteriaSetUnit.model';

export const getCriteriaSetMetaHandler = asyncHandler(async (_req, res) => {
  ok(res, await service.getCriteriaSetMeta());
});

export const listCriteriaSetUnitsHandler = asyncHandler(async (req, res) => {
  ok(res, await service.listCriteriaSetUnits(req.query.kind as CriteriaSetUnitKind | undefined));
});

export const getCriteriaSetUnitHandler = asyncHandler(async (req, res) => {
  ok(res, await service.getCriteriaSetUnit(req.params.id));
});

export const createCriteriaSetUnitHandler = asyncHandler(async (req, res) => {
  const { unit, changes } = await service.createCriteriaSetUnit(req.user!.sub, req.body);
  await recordAudit({
    action: 'criteria_set.unit_create',
    actor: requestActor(req.user),
    target: { type: 'criteria_set_unit', id: unit.id, label: unit.title },
    changes: { kind: unit.kind, key: unit.key, ...changes },
  });
  res.set('Location', `/api/v1/criteria-set/units/${unit.id}`);
  ok(res, unit, 201);
});

export const saveCriteriaSetUnitHandler = asyncHandler(async (req, res) => {
  const { unit, changes } = await service.saveCriteriaSetUnit(req.user!.sub, req.params.id, req.body.revision, req.body.definition);
  await recordAudit({
    action: 'criteria_set.unit_update',
    actor: requestActor(req.user),
    target: { type: 'criteria_set_unit', id: unit.id, label: unit.title },
    changes: { revision: unit.revision, ...changes },
  });
  ok(res, unit);
});

export const deleteCriteriaSetUnitHandler = asyncHandler(async (req, res) => {
  const deleted = await service.deleteCriteriaSetUnit(req.params.id, req.body.revision);
  await recordAudit({
    action: 'criteria_set.unit_delete',
    actor: requestActor(req.user),
    target: { type: 'criteria_set_unit', id: deleted.id, label: deleted.title },
    changes: { kind: deleted.kind, key: deleted.key },
  });
  ok(res, deleted);
});

const unitStatusHandler = (action: 'criteria_set.unit_retire' | 'criteria_set.unit_restore') =>
  asyncHandler(async (req, res) => {
    const change = action === 'criteria_set.unit_retire' ? service.retireCriteriaSetUnit : service.restoreCriteriaSetUnit;
    const unit = await change(req.user!.sub, req.params.id, req.body.revision);
    await recordAudit({
      action,
      actor: requestActor(req.user),
      target: { type: 'criteria_set_unit', id: unit.id, label: unit.title },
      changes: { kind: unit.kind, key: unit.key },
    });
    ok(res, unit);
  });

export const retireCriteriaSetUnitHandler = unitStatusHandler('criteria_set.unit_retire');
export const restoreCriteriaSetUnitHandler = unitStatusHandler('criteria_set.unit_restore');

export const checkCriteriaSetCandidateHandler = asyncHandler(async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  ok(res, await publishing.checkCriteriaSetCandidate());
});

export const publishCriteriaSetHandler = asyncHandler(async (req, res) => {
  const { release, changes } = await publishing.publishCriteriaSet(req.user!.sub, req.body);
  await recordAudit({
    action: 'criteria_set.publish',
    actor: requestActor(req.user),
    target: { type: 'criteria_set_release', id: release.id, label: release.version },
    changes: {
      checks: {
        added: changes.checks.added.map((check) => check.code),
        removed: changes.checks.removed.map((check) => check.code),
        changed: changes.checks.changed.map((check) => check.code),
      },
      facts: changes.facts.added.length + changes.facts.removed.length + changes.facts.changed.length,
      criteriaSets: changes.criteriaSets.added.length + changes.criteriaSets.removed.length + changes.criteriaSets.changed.length,
    },
  });
  res.set('Location', `/api/v1/criteria-set/releases/${release.id}`);
  ok(res, { release, changes }, 201);
});

export const listCriteriaSetReleasesHandler = asyncHandler(async (_req, res) => {
  ok(res, await publishing.listCriteriaSetReleases());
});

export const getCriteriaSetReleaseHandler = asyncHandler(async (req, res) => {
  ok(res, await publishing.getCriteriaSetReleaseDetail(req.params.id));
});

export const activateCriteriaSetReleaseHandler = asyncHandler(async (req, res) => {
  const result = await publishing.activateCriteriaSetRelease(req.params.id);
  await recordAudit({
    action: 'criteria_set.activate',
    actor: requestActor(req.user),
    target: { type: 'criteria_set_release', id: result.release.id, label: result.release.version },
    changes: { previousVersion: result.previousRelease?.version ?? null },
  });
  ok(res, result);
});

export const createTestRunHandler = asyncHandler(async (req, res) => {
  const run = await testRuns.createTestRun(
    req.user!.sub,
    {
      contractType: req.body.contractType,
      ourParty: req.body.ourParty,
      industry: req.body.industry,
      sourceRunId: req.body.sourceRunId,
      file: req.file ? { buffer: req.file.buffer, originalname: req.file.originalname, mimetype: req.file.mimetype } : undefined,
    },
    enqueueTestRun,
  );
  await recordAudit({
    action: 'criteria_set.test_run',
    actor: requestActor(req.user),
    target: { type: 'criteria_set_test_run', id: run.id, label: run.fileName },
    changes: { contractType: run.contractType, baseVersion: run.baseVersion, reused: Boolean(run.sourceRunId) },
  });
  res.set('Location', `/api/v1/criteria-set/test-runs/${run.id}`);
  ok(res, run, 202);
});

export const listTestRunsHandler = asyncHandler(async (_req, res) => {
  ok(res, await testRuns.listTestRuns());
});

export const getTestRunHandler = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  ok(res, await testRuns.getTestRun(req.params.id));
});

export const getCriteriaSetLegalCheckHandler = asyncHandler(async (_req, res) => {
  ok(res, await legalCheck.getCriteriaSetLegalCheck());
});

export const refreshCriteriaSetLegalCheckHandler = asyncHandler(async (_req, res) => {
  ok(res, await legalCheck.refreshCriteriaSetLegalCheck());
});

export const getCriteriaSetCatalogHandler = asyncHandler(async (req, res) => {
  const { version, markdown } = await renderCriteriaSetCatalog(req.params.id);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', `inline; filename="criteria-set-catalog-${version}.md"`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(markdown);
});
