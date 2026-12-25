import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import { listContractProfilesHandler } from '../controllers/contractProfile.controller';
import { getContractTypeCriteriaHandler } from '../controllers/criteria.controller';
import { contractTypeCriteriaParamSchema, contractTypeCriteriaQuerySchema } from '../validations/criteria.validation';

const router = Router();

router.use(requireAuth);

router.get('/', listContractProfilesHandler);
router.get(
  '/:code/criteria',
  validate({ params: contractTypeCriteriaParamSchema, query: contractTypeCriteriaQuerySchema }),
  getContractTypeCriteriaHandler,
);

export default router;
