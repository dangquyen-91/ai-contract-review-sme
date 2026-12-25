import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { CONTRACT_REVIEW_ROLES, requireRole } from '../middlewares/rbac.middleware';
import { aiLimiter } from '../middlewares/rateLimit.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  cancelReviewHandler,
  getReviewHandler,
  retryReviewHandler,
  streamReviewHandler,
} from '../controllers/review.controller';
import {
  addFindingHandler,
  approveVerificationHandler,
  decideFindingHandler,
  getExpertWorkspaceHandler,
  getExpertOriginalFileHandler,
  getExpertFullTextHandler,
  shareVerificationOriginalHandler,
  getVerificationHandler,
  listVerificationQueueHandler,
  listExpertWorkHandler,
  removeFindingHandler,
  requestVerificationHandler,
  returnVerificationHandler,
  startVerificationHandler,
} from '../controllers/verification.controller';
import { reviewIdParamSchema } from '../validations/review.validation';
import { analysisFocusBodySchema } from '../validations/contract.validation';
import {
  bookExpertMeetingHandler,
  getExpertMeetingHandler,
  listFreeSlotsHandler,
  issueChatTicketHandler,
  listExpertMessagesHandler,
  sendExpertMessageHandler,
  updateExpertMeetingHandler,
} from '../controllers/expertChat.controller';
import { getExpertFeedbackHandler, saveExpertFeedbackHandler } from '../controllers/expertFeedback.controller';
import { getReviewCriteriaHandler } from '../controllers/criteria.controller';
import { expertChatQuerySchema, expertChatTicketSchema, sendExpertMessageSchema } from '../validations/expertChat.validation';
import {
  bookExpertMeetingSchema,
  expertMeetingQuerySchema,
  updateExpertMeetingSchema,
} from '../validations/expertMeeting.validation';
import { expertFeedbackQuerySchema, saveExpertFeedbackSchema } from '../validations/expertFeedback.validation';
import {
  addFindingBodySchema,
  approveVerificationBodySchema,
  decideFindingBodySchema,
  requestVerificationBodySchema,
  returnVerificationBodySchema,
  verificationFindingParamSchema,
  verificationQueueQuerySchema,
  expertWorkQuerySchema,
  expertWorkspaceQuerySchema,
  expertOriginalFileQuerySchema,
  shareVerificationOriginalBodySchema,
} from '../validations/verification.validation';

const router = Router();

router.use(requireAuth);

router.get(
  '/:reviewId/verification/messages',
  requireRole('owner', 'staff', 'user', 'expert'),
  validate({ params: reviewIdParamSchema, query: expertChatQuerySchema }),
  listExpertMessagesHandler,
);

router.post(
  '/:reviewId/verification/messages',
  requireRole('owner', 'staff', 'user', 'expert'),
  validate({ params: reviewIdParamSchema, body: sendExpertMessageSchema }),
  sendExpertMessageHandler,
);

// Short-lived pass to open the chat WebSocket (see expertChatRealtime.service.ts).
router.post(
  '/:reviewId/verification/chat-ticket',
  requireRole('owner', 'staff', 'user', 'expert'),
  validate({ params: reviewIdParamSchema, body: expertChatTicketSchema }),
  issueChatTicketHandler,
);

// Online meeting: the requester books, the expert confirms with a Google Meet link and writes the minutes.
router.get(
  '/:reviewId/verification/meeting',
  requireRole('owner', 'staff', 'user', 'expert'),
  validate({ params: reviewIdParamSchema, query: expertMeetingQuerySchema }),
  getExpertMeetingHandler,
);

router.get(
  '/:reviewId/verification/meeting/slots',
  requireRole('owner', 'staff', 'user'),
  validate({ params: reviewIdParamSchema, query: expertMeetingQuerySchema }),
  listFreeSlotsHandler,
);

router.post(
  '/:reviewId/verification/meeting',
  requireRole('owner', 'staff', 'user'),
  validate({ params: reviewIdParamSchema, body: bookExpertMeetingSchema }),
  bookExpertMeetingHandler,
);

router.patch(
  '/:reviewId/verification/meeting',
  requireRole('owner', 'staff', 'user', 'expert'),
  validate({ params: reviewIdParamSchema, body: updateExpertMeetingSchema }),
  updateExpertMeetingHandler,
);

router.get(
  '/:reviewId/verification/feedback',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: reviewIdParamSchema, query: expertFeedbackQuerySchema }),
  getExpertFeedbackHandler,
);

router.put(
  '/:reviewId/verification/feedback',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: reviewIdParamSchema, body: saveExpertFeedbackSchema }),
  saveExpertFeedbackHandler,
);

router.get('/my-verifications', requireRole('expert'), validate({ query: expertWorkQuerySchema }), listExpertWorkHandler);

router.get(
  '/verification-queue',
  requireRole('expert'),
  validate({ query: verificationQueueQuerySchema }),
  listVerificationQueueHandler,
);

router.get('/:reviewId', validate({ params: reviewIdParamSchema }), getReviewHandler);

router.get('/:reviewId/criteria', validate({ params: reviewIdParamSchema }), getReviewCriteriaHandler);

router.get('/:reviewId/events', validate({ params: reviewIdParamSchema }), streamReviewHandler);

router.post(
  '/:reviewId/cancel',
  requireRole(...CONTRACT_REVIEW_ROLES),
  validate({ params: reviewIdParamSchema }),
  cancelReviewHandler,
);

router.post(
  '/:reviewId/retry',
  requireRole(...CONTRACT_REVIEW_ROLES),
  aiLimiter,
  validate({ params: reviewIdParamSchema, body: analysisFocusBodySchema }),
  retryReviewHandler,
);

router.get(
  '/:reviewId/verification',
  requireRole(...CONTRACT_REVIEW_ROLES.filter((role) => role !== 'expert')),
  validate({ params: reviewIdParamSchema }),
  getVerificationHandler,
);

router.get(
  '/:reviewId/verification/workspace',
  requireRole('expert'),
  validate({ params: reviewIdParamSchema, query: expertWorkspaceQuerySchema }),
  getExpertWorkspaceHandler,
);

router.get(
  '/:reviewId/verification/original-file',
  requireRole('expert'),
  validate({ params: reviewIdParamSchema, query: expertOriginalFileQuerySchema }),
  getExpertOriginalFileHandler,
);

router.get(
  '/:reviewId/verification/full-text',
  requireRole('expert'),
  validate({ params: reviewIdParamSchema, query: expertOriginalFileQuerySchema }),
  getExpertFullTextHandler,
);

router.post(
  '/:reviewId/verification/share-original',
  requireRole('owner', 'staff', 'user'),
  validate({ params: reviewIdParamSchema, body: shareVerificationOriginalBodySchema }),
  shareVerificationOriginalHandler,
);

router.post(
  '/:reviewId/verification/request',
  requireRole('owner', 'staff', 'user'),
  validate({ params: reviewIdParamSchema, body: requestVerificationBodySchema }),
  requestVerificationHandler,
);

router.post(
  '/:reviewId/verification/start',
  requireRole('expert'),
  validate({ params: reviewIdParamSchema }),
  startVerificationHandler,
);

router.post(
  '/:reviewId/verification/findings',
  requireRole('expert'),
  validate({ params: reviewIdParamSchema, body: addFindingBodySchema }),
  addFindingHandler,
);

router.put(
  '/:reviewId/verification/findings/:findingId',
  requireRole('expert'),
  validate({ params: verificationFindingParamSchema, body: decideFindingBodySchema }),
  decideFindingHandler,
);

router.delete(
  '/:reviewId/verification/findings/:findingId',
  requireRole('expert'),
  validate({ params: verificationFindingParamSchema }),
  removeFindingHandler,
);

router.post(
  '/:reviewId/verification/approve',
  requireRole('expert'),
  validate({ params: reviewIdParamSchema, body: approveVerificationBodySchema }),
  approveVerificationHandler,
);

router.post(
  '/:reviewId/verification/return',
  requireRole('expert'),
  validate({ params: reviewIdParamSchema, body: returnVerificationBodySchema }),
  returnVerificationHandler,
);

export default router;
