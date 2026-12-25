import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import { saveExpertScheduleSchema } from '../validations/expertSchedule.validation';
import { getOwnScheduleHandler, saveOwnScheduleHandler } from '../controllers/expertSchedule.controller';

// When the signed-in expert can meet requesters. Requesters only see free times, under
// /reviews/:reviewId/verification/meeting/slots.
const router = Router();
router.use(requireAuth, requireRole('expert'));
router.get('/mine', getOwnScheduleHandler);
router.put('/mine', validate({ body: saveExpertScheduleSchema }), saveOwnScheduleHandler);

export default router;
