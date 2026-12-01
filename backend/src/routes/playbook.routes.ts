import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import { aiLimiter } from '../middlewares/rateLimit.middleware';
import { contractFileUpload } from '../middlewares/upload.middleware';
import * as controller from '../controllers/playbook.controller';
import {
  createPlaybookUnitSchema,
  createTestRunSchema,
  playbookReleaseIdSchema,
  playbookUnitIdSchema,
  playbookUnitListSchema,
  playbookUnitRevisionSchema,
  publishPlaybookSchema,
  savePlaybookUnitSchema,
  testRunIdSchema,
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
router.get('/releases/:id/catalog', validate({ params: playbookReleaseIdSchema }), controller.getPlaybookCatalogHandler);

router.post(
  '/test-runs',
  aiLimiter,
  contractFileUpload.single('file'),
  validate({ body: createTestRunSchema }),
  controller.createTestRunHandler,
);
router.get('/legal-check', controller.getPlaybookLegalCheckHandler);
router.post('/legal-check', controller.refreshPlaybookLegalCheckHandler);
router.get('/test-runs', controller.listTestRunsHandler);
router.get('/test-runs/:id', validate({ params: testRunIdSchema }), controller.getTestRunHandler);

export default router;
