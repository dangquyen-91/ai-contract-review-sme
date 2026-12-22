import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import { getContractReportHandler, getReportsHandler } from '../controllers/reports.controller';
import { contractReportQuerySchema, reportQuerySchema } from '../validations/reports.validation';

const router = Router();
router.get(
  '/',
  requireAuth,
  requireRole('administrator', 'owner'),
  validate({ query: reportQuerySchema }),
  getReportsHandler,
);
router.get(
  '/contracts',
  requireAuth,
  requireRole('owner'),
  validate({ query: contractReportQuerySchema }),
  getContractReportHandler,
);
export default router;
