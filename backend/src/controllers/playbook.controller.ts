import { asyncHandler } from '../utils/asyncHandler';
import { ok } from '../utils/ApiResponse';
import * as service from '../services/playbook/playbookUnit.service';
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
  res.set('Location', `/api/v1/manager/playbooks/units/${unit.id}`);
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
