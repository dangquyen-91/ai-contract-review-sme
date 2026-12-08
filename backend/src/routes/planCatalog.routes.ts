import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  createPlanHandler,
  listPlanCatalogHandler,
  setPlanStatusHandler,
  updatePlanHandler,
  updateTopUpPackHandler,
} from '../controllers/planCatalog.controller';
import {
  createPlanBody,
  planCodeParams,
  planStatusBody,
  topUpPackCodeParams,
  updatePlanBody,
  updateTopUpPackBody,
} from '../validations/planCatalog.validation';

// Plans and top-up packs for Managers: prices and limits, new plans and plans taken off sale.
// The business trial is a fixed policy and is not managed here.
const router = Router();
router.use(requireAuth, requireRole('manager'));
router.get('/', listPlanCatalogHandler);
router.post('/plans', validate({ body: createPlanBody }), createPlanHandler);
router.patch('/plans/:code', validate({ params: planCodeParams, body: updatePlanBody }), updatePlanHandler);
router.patch('/plans/:code/status', validate({ params: planCodeParams, body: planStatusBody }), setPlanStatusHandler);
router.patch(
  '/top-up-packs/:code',
  validate({ params: topUpPackCodeParams, body: updateTopUpPackBody }),
  updateTopUpPackHandler,
);

export default router;
