import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import { aiBudgetSchema, aiJobListSchema, aiJobParamsSchema, auditListSchema } from '../validations/adminOperations.validation';
import {
  aiJobOverviewHandler,
  aiUsageHandler,
  cancelAiJobHandler,
  checkAiKeyHandler,
  listAiJobsHandler,
  listAuditEventsHandler,
  setAiBudgetHandler,
} from '../controllers/adminOperations.controller';

// Platform operations: AI job monitoring and the audit log, for Administrators only.
export const aiJobRoutes = Router();
aiJobRoutes.use(requireAuth, requireRole('administrator'));
aiJobRoutes.get('/overview', aiJobOverviewHandler);
aiJobRoutes.get('/', validate({ query: aiJobListSchema }), listAiJobsHandler);
aiJobRoutes.post('/:id/cancel', validate({ params: aiJobParamsSchema }), cancelAiJobHandler);

// Tokens, estimated cost and the state of the Gemini key.
export const aiUsageRoutes = Router();
aiUsageRoutes.use(requireAuth, requireRole('administrator'));
aiUsageRoutes.get('/', aiUsageHandler);
aiUsageRoutes.put('/budget', validate({ body: aiBudgetSchema }), setAiBudgetHandler);
aiUsageRoutes.post('/key-check', checkAiKeyHandler);

export const auditLogRoutes = Router();
auditLogRoutes.use(requireAuth, requireRole('administrator'));
auditLogRoutes.get('/', validate({ query: auditListSchema }), listAuditEventsHandler);
