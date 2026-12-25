import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/ApiResponse';
import * as service from '../services/playbook/playbookUnit.service';
import * as publishing from '../services/playbook/playbookPublish.service';
import * as testRuns from '../services/playbook/playbookTestRun.service';
import { enqueueTestRun } from '../services/playbook/playbookTestRunWorker.service';
import * as legalCheck from '../services/playbook/playbookLegalCheck.service';
import { renderPlaybookCatalog } from '../services/playbook/playbookCatalog.service';
import { recordAudit, requestActor } from '../services/audit/audit.service';
import type { PlaybookUnitKind } from '../models/playbookUnit.model';

export const getPlaybookMetaHandler = asyncHandler(async (_req, res) => {
  ok(res, await service.getPlaybookMeta());
});

export const listPlaybookUnitsHandler = asyncHandler(async (req, res) => {
  ok(res, await service.listPlaybookUnits(req.query.kind as PlaybookUnitKind | undefined));
});

export const getPlaybookUnitHandler = asyncHandler(async (req, res) => {
  ok(res, await service.getPlaybookUnit(req.params.id));
});

export const createPlaybookUnitHandler = asyncHandler(async (req, res) => {
  const { unit, changes } = await service.createPlaybookUnit(req.user!.sub, req.body);
  await recordAudit({
    action: 'playbook.unit_create',
    actor: requestActor(req.user),
    target: { type: 'playbook_unit', id: unit.id, label: unit.title },
    changes: { kind: unit.kind, key: unit.key, ...changes },
  });
  res.set('Location', `/api/v1/playbook/units/${unit.id}`);
  ok(res, unit, 201);
});

export const savePlaybookUnitHandler = asyncHandler(async (req, res) => {
  const { unit, changes } = await service.savePlaybookUnit(req.user!.sub, req.params.id, req.body.revision, req.body.definition);
  await recordAudit({
    action: 'playbook.unit_update',
    actor: requestActor(req.user),
    target: { type: 'playbook_unit', id: unit.id, label: unit.title },
    changes: { revision: unit.revision, ...changes },
  });
  ok(res, unit);
});

export const deletePlaybookUnitHandler = asyncHandler(async (req, res) => {
  const deleted = await service.deletePlaybookUnit(req.params.id, req.body.revision);
  await recordAudit({
    action: 'playbook.unit_delete',
    actor: requestActor(req.user),
    target: { type: 'playbook_unit', id: deleted.id, label: deleted.title },
    changes: { kind: deleted.kind, key: deleted.key },
  });
  ok(res, deleted);
});

const unitStatusHandler = (action: 'playbook.unit_retire' | 'playbook.unit_restore') =>
  asyncHandler(async (req, res) => {
    const change = action === 'playbook.unit_retire' ? service.retirePlaybookUnit : service.restorePlaybookUnit;
    const unit = await change(req.user!.sub, req.params.id, req.body.revision);
    await recordAudit({
      action,
      actor: requestActor(req.user),
      target: { type: 'playbook_unit', id: unit.id, label: unit.title },
      changes: { kind: unit.kind, key: unit.key },
    });
    ok(res, unit);
  });

export const retirePlaybookUnitHandler = unitStatusHandler('playbook.unit_retire');
export const restorePlaybookUnitHandler = unitStatusHandler('playbook.unit_restore');

export const checkPlaybookCandidateHandler = asyncHandler(async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  ok(res, await publishing.checkPlaybookCandidate());
});

export const publishPlaybookHandler = asyncHandler(async (req, res) => {
  const { release, changes } = await publishing.publishPlaybook(req.user!.sub, req.body);
  await recordAudit({
    action: 'playbook.publish',
    actor: requestActor(req.user),
    target: { type: 'playbook_release', id: release.id, label: release.version },
    changes: {
      checks: {
        added: changes.checks.added.map((check) => check.code),
        removed: changes.checks.removed.map((check) => check.code),
        changed: changes.checks.changed.map((check) => check.code),
      },
      facts: changes.facts.added.length + changes.facts.removed.length + changes.facts.changed.length,
      playbooks: changes.playbooks.added.length + changes.playbooks.removed.length + changes.playbooks.changed.length,
    },
  });
  res.set('Location', `/api/v1/playbook/releases/${release.id}`);
  ok(res, { release, changes }, 201);
});

export const listPlaybookReleasesHandler = asyncHandler(async (_req, res) => {
  ok(res, await publishing.listPlaybookReleases());
});

export const getPlaybookReleaseHandler = asyncHandler(async (req, res) => {
  ok(res, await publishing.getPlaybookReleaseDetail(req.params.id));
});

export const activatePlaybookReleaseHandler = asyncHandler(async (req, res) => {
  const result = await publishing.activatePlaybookRelease(req.params.id);
  await recordAudit({
    action: 'playbook.activate',
    actor: requestActor(req.user),
    target: { type: 'playbook_release', id: result.release.id, label: result.release.version },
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
    action: 'playbook.test_run',
    actor: requestActor(req.user),
    target: { type: 'playbook_test_run', id: run.id, label: run.fileName },
    changes: { contractType: run.contractType, baseVersion: run.baseVersion, reused: Boolean(run.sourceRunId) },
  });
  res.set('Location', `/api/v1/playbook/test-runs/${run.id}`);
  ok(res, run, 202);
});

export const listTestRunsHandler = asyncHandler(async (_req, res) => {
  ok(res, await testRuns.listTestRuns());
});

export const getTestRunHandler = asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  ok(res, await testRuns.getTestRun(req.params.id));
});

export const getPlaybookLegalCheckHandler = asyncHandler(async (_req, res) => {
  ok(res, await legalCheck.getPlaybookLegalCheck());
});

export const refreshPlaybookLegalCheckHandler = asyncHandler(async (_req, res) => {
  ok(res, await legalCheck.refreshPlaybookLegalCheck());
});

export const getPlaybookCatalogHandler = asyncHandler(async (req, res) => {
  const { version, markdown } = await renderPlaybookCatalog(req.params.id);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', `inline; filename="playbook-catalog-${version}.md"`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(markdown);
});
