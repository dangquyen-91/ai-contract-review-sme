import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import { aiJobListSchema, aiJobParamsSchema, auditListSchema } from '../validations/adminOperations.validation';
import {
  aiJobOverviewHandler,
  cancelAiJobHandler,
  listAiJobsHandler,
  listAuditEventsHandler,
} from '../controllers/adminOperations.controller';

// Platform operations: AI job monitoring and the audit log, for Administrators only.
export const aiJobRoutes = Router();
aiJobRoutes.use(requireAuth, requireRole('administrator'));
aiJobRoutes.get('/overview', aiJobOverviewHandler);
aiJobRoutes.get('/', validate({ query: aiJobListSchema }), listAiJobsHandler);
aiJobRoutes.post('/:id/cancel', validate({ params: aiJobParamsSchema }), cancelAiJobHandler);

export const auditLogRoutes = Router();
auditLogRoutes.use(requireAuth, requireRole('administrator'));
auditLogRoutes.get('/', validate({ query: auditListSchema }), listAuditEventsHandler);
