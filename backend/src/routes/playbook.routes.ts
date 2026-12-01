import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import * as controller from '../controllers/playbook.controller';
import {
  createPlaybookUnitSchema,
  playbookReleaseIdSchema,
  playbookUnitIdSchema,
  playbookUnitListSchema,
  playbookUnitRevisionSchema,
  publishPlaybookSchema,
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
router.post(
  '/units/:id/retire',
  validate({ params: playbookUnitIdSchema, body: playbookUnitRevisionSchema }),
  controller.retirePlaybookUnitHandler,
);
router.post(
  '/units/:id/restore',
  validate({ params: playbookUnitIdSchema, body: playbookUnitRevisionSchema }),
  controller.restorePlaybookUnitHandler,
);

router.get('/candidate', controller.checkPlaybookCandidateHandler);
router.post('/publish', validate({ body: publishPlaybookSchema }), controller.publishPlaybookHandler);
router.get('/releases', controller.listPlaybookReleasesHandler);
router.get('/releases/:id', validate({ params: playbookReleaseIdSchema }), controller.getPlaybookReleaseHandler);
router.post('/releases/:id/activate', validate({ params: playbookReleaseIdSchema }), controller.activatePlaybookReleaseHandler);

export default router;
