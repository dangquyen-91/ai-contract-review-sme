import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import {
  CONTRACT_DELETE_ROLES,
  CONTRACT_REVIEW_ROLES,
  CONTRACT_UPLOAD_ROLES,
  requireRole,
} from '../middlewares/rbac.middleware';
import { aiLimiter } from '../middlewares/rateLimit.middleware';
import { validate } from '../middlewares/validate.middleware';
import { contractFileUpload } from '../middlewares/upload.middleware';
import {
  confirmContractProfileHandler,
  contractReviewQuoteHandler,
  createContractHandler,
  createContractVersionHandler,
  deleteContractHandler,
  getContractFileHandler,
  getContractHandler,
  getContractTextHandler,
  listContractsHandler,
  listContractVersionsHandler,
  compareContractVersionsHandler,
  getVersionMatchHandler,
  attachVersionHandler,
  detachVersionHandler,
  retryClassificationHandler,
} from '../controllers/contract.controller';
import { listClausesHandler } from '../controllers/clause.controller';
import { getShareSummaryHandler } from '../controllers/shareSummary.controller';
import { getReviewScopeHandler } from '../controllers/criteria.controller';
import {
  removeProposedRevisionHandler,
  updateProposedRevisionHandler,
  listRiskFindingsHandler,
  listKeyTermsHandler,
} from '../controllers/risk.controller';
import {
  askAboutContractHandler,
  listChatMessagesHandler,
  streamAboutContractHandler,
} from '../controllers/chat.controller';
import { listReviewsHandler, startReviewHandler } from '../controllers/review.controller';
import {
  analysisFocusBodySchema,
  confirmContractProfileSchema,
  chatMessageBodySchema,
  contractIdParamSchema,
  versionCompareQuerySchema,
  contractTextQuerySchema,
  contractFileQuerySchema,
  shareSummaryQuerySchema,
  createContractSchema,
  createContractVersionSchema,
  attachVersionSchema,
  versionParamSchema,
  versionQuerySchema,
  resultQuerySchema,
  findingParamSchema,
  listContractsQuerySchema,
  updateProposedRevisionBodySchema,
  issueParamSchema,
  issueDecisionBodySchema,
  issueSourceQuerySchema,
  approvalActionParamSchema,
  approvalBodySchema,
  issueProposalBodySchema,
} from '../validations/contract.validation';
import {
  approvalActionHandler,
  clearIssueDecisionHandler,
  decideIssueHandler,
  getContractIssuesHandler,
  getNegotiationHandler,
  updateProposalHandler,
  exportNegotiationHandler,
} from '../controllers/issue.controller';

const router = Router();

router.use(requireAuth);

router.get('/', validate({ query: listContractsQuerySchema }), listContractsHandler);

router.post(
  '/',
  requireRole(...CONTRACT_UPLOAD_ROLES),
  contractFileUpload.single('file'),
  validate({ body: createContractSchema }),
  createContractHandler,
  createContractVersionHandler,
);

router.get('/:id', validate({ params: contractIdParamSchema }), getContractHandler);
router.get('/:id/review-payment', validate({ params: contractIdParamSchema }), contractReviewQuoteHandler);
router.get('/:id/review-scope', validate({ params: contractIdParamSchema }), getReviewScopeHandler);

router.get('/:id/versions', validate({ params: contractIdParamSchema }), listContractVersionsHandler);
router.get(
  '/:id/versions/compare',
  validate({ params: contractIdParamSchema, query: versionCompareQuerySchema }),
  compareContractVersionsHandler,
);
router.get('/:id/issues', validate({ params: contractIdParamSchema }), getContractIssuesHandler);
router.put(
  '/:id/issues/:code',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: issueParamSchema, body: issueDecisionBodySchema }),
  decideIssueHandler,
);
router.delete(
  '/:id/issues/:code',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: issueParamSchema, query: issueSourceQuerySchema }),
  clearIssueDecisionHandler,
);
router.put(
  '/:id/issues/:code/proposal',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: issueParamSchema, body: issueProposalBodySchema }),
  updateProposalHandler,
);
router.get('/:id/negotiation', validate({ params: contractIdParamSchema }), getNegotiationHandler);
router.get('/:id/negotiation/docx', validate({ params: contractIdParamSchema }), exportNegotiationHandler);
router.post(
  '/:id/approval/:action',
  requireRole('owner', 'staff'),
  validate({ params: approvalActionParamSchema, body: approvalBodySchema }),
  approvalActionHandler,
);
router.get('/:id/version-match', validate({ params: contractIdParamSchema }), getVersionMatchHandler);
router.post(
  '/:id/versions',
  requireRole(...CONTRACT_UPLOAD_ROLES),
  contractFileUpload.single('file'),
  validate({ params: contractIdParamSchema, body: createContractVersionSchema }),
  createContractVersionHandler,
);
router.post(
  '/:id/versions/attach',
  requireRole(...CONTRACT_UPLOAD_ROLES),
  validate({ params: contractIdParamSchema, body: attachVersionSchema }),
  attachVersionHandler,
);
router.post(
  '/:id/versions/:versionId/detach',
  requireRole(...CONTRACT_UPLOAD_ROLES),
  validate({ params: versionParamSchema }),
  detachVersionHandler,
);

router.patch(
  '/:id/profile',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: contractIdParamSchema, body: confirmContractProfileSchema }),
  confirmContractProfileHandler,
);

router.post(
  '/:id/classify',
  requireRole(...CONTRACT_REVIEW_ROLES),
  aiLimiter,
  validate({ params: contractIdParamSchema }),
  retryClassificationHandler,
);

router.get(
  '/:id/text',
  validate({ params: contractIdParamSchema, query: contractTextQuerySchema }),
  getContractTextHandler,
);

router.get('/:id/file', validate({ params: contractIdParamSchema, query: contractFileQuerySchema }), getContractFileHandler);

router.get('/:id/share-summary', validate({ params: contractIdParamSchema, query: shareSummaryQuerySchema }), getShareSummaryHandler);

router.post(
  '/:id/reviews',
  requireRole(...CONTRACT_REVIEW_ROLES),
  aiLimiter,
  validate({ params: contractIdParamSchema, body: analysisFocusBodySchema }),
  startReviewHandler,
);

router.get('/:id/reviews', validate({ params: contractIdParamSchema }), listReviewsHandler);

router.get(
  '/:id/clauses',
  validate({ params: contractIdParamSchema, query: resultQuerySchema }),
  listClausesHandler,
);

router.get(
  '/:id/risks',
  validate({ params: contractIdParamSchema, query: resultQuerySchema }),
  listRiskFindingsHandler,
);

router.get(
  '/:id/key-terms',
  validate({ params: contractIdParamSchema, query: versionQuerySchema }),
  listKeyTermsHandler,
);

router.patch(
  '/:id/risks/:findingId',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: findingParamSchema, body: updateProposedRevisionBodySchema }),
  updateProposedRevisionHandler,
);

router.delete(
  '/:id/risks/:findingId/revision',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: findingParamSchema }),
  removeProposedRevisionHandler,
);

router.get(
  '/:id/chat',
  validate({ params: contractIdParamSchema, query: versionQuerySchema }),
  listChatMessagesHandler,
);

router.post(
  '/:id/chat',
  requireRole(...CONTRACT_REVIEW_ROLES),
  aiLimiter,
  validate({ params: contractIdParamSchema, body: chatMessageBodySchema }),
  askAboutContractHandler,
);

router.post(
  '/:id/chat/stream',
  requireRole(...CONTRACT_REVIEW_ROLES),
  aiLimiter,
  validate({ params: contractIdParamSchema, body: chatMessageBodySchema }),
  streamAboutContractHandler,
);

router.delete(
  '/:id',
  requireRole(...CONTRACT_DELETE_ROLES),
  validate({ params: contractIdParamSchema }),
  deleteContractHandler,
);

export default router;
