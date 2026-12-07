import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/ApiResponse';
import { recordAudit, requestActor } from '../services/audit/audit.service';
import * as service from '../services/billing/planCatalog.service';
import type { TopUpPackCode } from '../models/subscription.model';

export const listPlanCatalogHandler = asyncHandler(async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  ok(res, await service.listPlanCatalog());
});

export const updatePlanHandler = asyncHandler(async (req, res) => {
  const { updatedAt, ...changes } = req.body;
  const result = await service.updatePlan(req.params.code, updatedAt, changes);
  if (Object.keys(result.changes).length)
    await recordAudit({
      action: 'plan.update',
      actor: requestActor(req.user),
      target: { type: 'plan', id: result.plan.code, label: result.plan.name },
      changes: result.changes,
    });
  ok(res, result.plan);
});

export const createPlanHandler = asyncHandler(async (req, res) => {
  const plan = await service.createPlan(req.body);
  await recordAudit({
    action: 'plan.create',
    actor: requestActor(req.user),
    target: { type: 'plan', id: plan.code, label: plan.name },
    changes: Object.fromEntries(
      (['audience', 'price', 'analysisLimit', 'draftingLimit', 'chatLimit', 'memberLimit', 'expertSupport'] as const).map(
        (field) => [field, { from: null, to: plan[field] }],
      ),
    ),
  });
  ok(res, plan, 201);
});

export const setPlanStatusHandler = asyncHandler(async (req, res) => {
  const { updatedAt, isActive } = req.body;
  const result = await service.setPlanStatus(req.params.code, updatedAt, isActive);
  if (result.changed)
    await recordAudit({
      action: isActive ? 'plan.activate' : 'plan.deactivate',
      actor: requestActor(req.user),
      target: { type: 'plan', id: result.plan.code, label: result.plan.name },
      changes: { isActive: { from: !isActive, to: isActive } },
    });
  ok(res, result.plan);
});

export const updateBusinessTrialHandler = asyncHandler(async (req, res) => {
  const { updatedAt, ...changes } = req.body;
  const result = await service.updateBusinessTrial(updatedAt, changes);
  if (Object.keys(result.changes).length)
    await recordAudit({
      action: 'plan.update',
      actor: requestActor(req.user),
      target: { type: 'plan', id: result.trial.code, label: result.trial.name },
      changes: result.changes,
    });
  ok(res, result.trial);
});

export const updateTopUpPackHandler = asyncHandler(async (req, res) => {
  const { updatedAt, ...changes } = req.body;
  const result = await service.updateTopUpPack(req.params.code as TopUpPackCode, updatedAt, changes);
  if (Object.keys(result.changes).length)
    await recordAudit({
      action: 'plan.update_top_up',
      actor: requestActor(req.user),
      target: { type: 'top_up_pack', id: result.pack.code, label: result.pack.name },
      changes: result.changes,
    });
  ok(res, result.pack);
});
