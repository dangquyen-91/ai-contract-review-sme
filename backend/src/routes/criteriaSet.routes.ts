import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import { aiLimiter } from '../middlewares/rateLimit.middleware';
import { contractFileUpload } from '../middlewares/upload.middleware';
import * as controller from '../controllers/criteriaSet.controller';
import {
  createCriteriaSetUnitSchema,
  createTestRunSchema,
  criteriaSetReleaseIdSchema,
  criteriaSetUnitIdSchema,
  criteriaSetUnitListSchema,
  criteriaSetUnitRevisionSchema,
  publishCriteriaSetSchema,
  saveCriteriaSetUnitSchema,
  testRunIdSchema,
} from '../validations/criteriaSet.validation';

const router = Router();
router.use(requireAuth, requireRole('manager'));

router.get('/meta', controller.getCriteriaSetMetaHandler);
router.get('/units', validate({ query: criteriaSetUnitListSchema }), controller.listCriteriaSetUnitsHandler);
router.post('/units', validate({ body: createCriteriaSetUnitSchema }), controller.createCriteriaSetUnitHandler);
router.get('/units/:id', validate({ params: criteriaSetUnitIdSchema }), controller.getCriteriaSetUnitHandler);
router.patch(
  '/units/:id',
  validate({ params: criteriaSetUnitIdSchema, body: saveCriteriaSetUnitSchema }),
  controller.saveCriteriaSetUnitHandler,
);
router.delete(
  '/units/:id',
  validate({ params: criteriaSetUnitIdSchema, body: criteriaSetUnitRevisionSchema }),
  controller.deleteCriteriaSetUnitHandler,
);
router.post(
  '/units/:id/retire',
  validate({ params: criteriaSetUnitIdSchema, body: criteriaSetUnitRevisionSchema }),
  controller.retireCriteriaSetUnitHandler,
);
router.post(
  '/units/:id/restore',
  validate({ params: criteriaSetUnitIdSchema, body: criteriaSetUnitRevisionSchema }),
  controller.restoreCriteriaSetUnitHandler,
);

router.get('/candidate', controller.checkCriteriaSetCandidateHandler);
router.post('/publish', validate({ body: publishCriteriaSetSchema }), controller.publishCriteriaSetHandler);
router.get('/releases', controller.listCriteriaSetReleasesHandler);
router.get('/releases/:id', validate({ params: criteriaSetReleaseIdSchema }), controller.getCriteriaSetReleaseHandler);
router.post('/releases/:id/activate', validate({ params: criteriaSetReleaseIdSchema }), controller.activateCriteriaSetReleaseHandler);
router.get('/releases/:id/catalog', validate({ params: criteriaSetReleaseIdSchema }), controller.getCriteriaSetCatalogHandler);

router.post(
  '/test-runs',
  aiLimiter,
  contractFileUpload.single('file'),
  validate({ body: createTestRunSchema }),
  controller.createTestRunHandler,
);
router.get('/legal-check', controller.getCriteriaSetLegalCheckHandler);
router.post('/legal-check', controller.refreshCriteriaSetLegalCheckHandler);
router.get('/test-runs', controller.listTestRunsHandler);
router.get('/test-runs/:id', validate({ params: testRunIdSchema }), controller.getTestRunHandler);

export default router;
