import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  listPlanCatalogHandler,
  updatePlanHandler,
  updateTopUpPackHandler,
} from '../controllers/planCatalog.controller';
import {
  planCodeParams,
  topUpPackCodeParams,
  updatePlanBody,
  updateTopUpPackBody,
} from '../validations/planCatalog.validation';

// Prices and limits of the plans and top-up packs, for Managers.
const router = Router();
router.use(requireAuth, requireRole('manager'));
router.get('/', listPlanCatalogHandler);
router.patch('/plans/:code', validate({ params: planCodeParams, body: updatePlanBody }), updatePlanHandler);
router.patch(
  '/top-up-packs/:code',
  validate({ params: topUpPackCodeParams, body: updateTopUpPackBody }),
  updateTopUpPackHandler,
);

export default router;
