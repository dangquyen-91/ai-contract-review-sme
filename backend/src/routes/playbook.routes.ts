import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import * as controller from '../controllers/playbook.controller';
import {
  createPlaybookUnitSchema,
  playbookUnitIdSchema,
  playbookUnitListSchema,
  playbookUnitRevisionSchema,
  savePlaybookUnitSchema,
} from '../validations/playbook.validation';

const router = Router();
router.use(requireAuth, requireRole('manager'));

router.get('/meta', controller.getPlaybookMetaHandler);
router.get('/units', validate({ query: playbookUnitListSchema }), controller.listPlaybookUnitsHandler);
router.post('/units', validate({ body: createPlaybookUnitSchema }), controller.createPlaybookUnitHandler);
router.get('/units/:id', validate({ params: playbookUnitIdSchema }), controller.getPlaybookUnitHandler);
router.patch(
  '/units/:id',
  validate({ params: playbookUnitIdSchema, body: savePlaybookUnitSchema }),
  controller.savePlaybookUnitHandler,
);
router.delete(
  '/units/:id',
  validate({ params: playbookUnitIdSchema, body: playbookUnitRevisionSchema }),
  controller.deletePlaybookUnitHandler,
);

export default router;
