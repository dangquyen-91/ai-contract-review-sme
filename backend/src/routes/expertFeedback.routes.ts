import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  expertRatingsQuerySchema,
  managedFeedbackQuerySchema,
  ownFeedbackQuerySchema,
} from '../validations/expertFeedback.validation';
import {
  listExpertRatingsHandler,
  listManagedFeedbackHandler,
  listOwnFeedbackHandler,
} from '../controllers/expertFeedback.controller';

// Ratings of finished verifications. Requesters submit them under /reviews/:reviewId/verification/feedback.
const router = Router();
router.use(requireAuth);
router.get('/mine', requireRole('expert'), validate({ query: ownFeedbackQuerySchema }), listOwnFeedbackHandler);
router.get('/experts', requireRole('manager'), validate({ query: expertRatingsQuerySchema }), listExpertRatingsHandler);
router.get('/', requireRole('manager'), validate({ query: managedFeedbackQuerySchema }), listManagedFeedbackHandler);

export default router;
