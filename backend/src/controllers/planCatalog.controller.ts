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
  const result = await service.updatePlan(req.params.code as service.ManagedPlanCode, updatedAt, changes);
  if (Object.keys(result.changes).length)
    await recordAudit({
      action: 'plan.update',
      actor: requestActor(req.user),
      target: { type: 'plan', id: result.plan.code, label: result.plan.name },
      changes: result.changes,
    });
  ok(res, result.plan);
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
