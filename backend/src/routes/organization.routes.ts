import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  createPaymentHandler,
  getPaymentReceiptHandler,
  requestInvoiceHandler,
  listPaymentsHandler,
  getPaymentHandler,
  syncPaymentHandler,
  cancelPaymentHandler,
} from '../controllers/payment.controller';
import {
  createPaymentSchema,
  paymentParamsSchema,
  invoiceRequestSchema,
  paymentListSchema,
} from '../validations/payment.validation';
import {
  getSubscriptionHandler,
  planQuoteHandler,
  scheduleDowngradeHandler,
  cancelDowngradeHandler,
} from '../controllers/subscription.controller';
import { downgradeSchema, planQuoteSchema } from '../validations/subscription.validation';
import {
  createOrganizationHandler,
  deleteOrganizationHandler,
  getOrganizationHandler,
  listOrganizationsHandler,
  updateOrganizationHandler,
  organizationAddressOptionsHandler,
  releaseTaxCodeHandler,
  reviewVerificationHandler,
  submitVerificationHandler,
  verificationDocumentHandler,
} from '../controllers/organization.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import {
  getReviewPolicyHandler,
  getReviewPolicyHistoryHandler,
  getReviewPolicyOptionsHandler,
  saveReviewPolicyHandler,
} from '../controllers/reviewPolicy.controller';
import {
  reviewPolicyHistoryQuerySchema,
  reviewPolicyOptionsQuerySchema,
  saveReviewPolicySchema,
} from '../validations/reviewPolicy.validation';
import { listOrganizationActivityHandler } from '../controllers/activity.controller';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import { businessLicenseUpload } from '../middlewares/upload.middleware';
import { invitationEmailLimiter } from '../middlewares/rateLimit.middleware';
import {
  createInvitationHandler,
  listInvitationsHandler,
  revokeInvitationHandler,
  listMembersHandler,
  removeMemberHandler,
  createInternalMemberHandler,
  resetInternalMemberPasswordHandler,
} from '../controllers/invitation.controller';
import {
  createInternalMemberSchema,
  createInvitationSchema,
  invitationParamsSchema,
  invitationPaginationSchema,
  memberParamsSchema,
} from '../validations/invitation.validation';
import {
  createOrganizationSchema,
  listOrganizationsQuerySchema,
  organizationIdParamSchema,
  releaseTaxCodeSchema,
  reviewVerificationSchema,
  updateOrganizationSchema,
} from '../validations/organization.validation';

const router = Router();

router.use(requireAuth);
router.get('/address-options', organizationAddressOptionsHandler);
const paymentLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  keyGenerator: (req) => req.user!.sub,
  standardHeaders: true,
  legacyHeaders: false,
});
router.post(
  '/:id/payments',
  paymentLimiter,
  validate({ params: organizationIdParamSchema, body: createPaymentSchema }),
  createPaymentHandler,
);
router.get(
  '/:id/payments',
  validate({ params: organizationIdParamSchema, query: paymentListSchema }),
  listPaymentsHandler,
);
router.get(
  '/:id/payments/:orderCode',
  validate({ params: paymentParamsSchema }),
  getPaymentHandler,
);
router.get(
  '/:id/payments/:orderCode/receipt',
  validate({ params: paymentParamsSchema }),
  getPaymentReceiptHandler,
);
router.post(
  '/:id/payments/:orderCode/invoice-request',
  paymentLimiter,
  validate({ params: paymentParamsSchema, body: invoiceRequestSchema }),
  requestInvoiceHandler,
);
router.post(
  '/:id/payments/:orderCode/sync',
  paymentLimiter,
  validate({ params: paymentParamsSchema }),
  syncPaymentHandler,
);
router.post(
  '/:id/payments/:orderCode/cancel',
  paymentLimiter,
  validate({ params: paymentParamsSchema }),
  cancelPaymentHandler,
);
router.get(
  '/:id/subscription',
  validate({ params: organizationIdParamSchema }),
  getSubscriptionHandler,
);
router.get(
  '/:id/subscription/quote',
  validate({ params: organizationIdParamSchema, query: planQuoteSchema }),
  planQuoteHandler,
);
router.get('/:id/usage', validate({ params: organizationIdParamSchema }), getSubscriptionHandler);
// Who did what in the organization, for its Owner.
router.get('/:id/activity', validate({ params: organizationIdParamSchema }), listOrganizationActivityHandler);
router.post(
  '/:id/subscription/downgrade',
  validate({ params: organizationIdParamSchema, body: downgradeSchema }),
  scheduleDowngradeHandler,
);
router.delete(
  '/:id/subscription/downgrade',
  validate({ params: organizationIdParamSchema }),
  cancelDowngradeHandler,
);
router.post(
  '/:id/invitations',
  requireRole('owner'),
  invitationEmailLimiter,
  validate({ params: organizationIdParamSchema, body: createInvitationSchema }),
  createInvitationHandler,
);
router.get(
  '/:id/invitations',
  requireRole('owner'),
  validate({ params: organizationIdParamSchema, query: invitationPaginationSchema }),
  listInvitationsHandler,
);
router.delete(
  '/:id/invitations/:invitationId',
  requireRole('owner'),
  validate({ params: invitationParamsSchema }),
  revokeInvitationHandler,
);
router.get(
  '/:id/members',
  requireRole('owner'),
  validate({ params: organizationIdParamSchema, query: invitationPaginationSchema }),
  listMembersHandler,
);
router.post(
  '/:id/members/internal',
  requireRole('owner'),
  invitationEmailLimiter,
  validate({ params: organizationIdParamSchema, body: createInternalMemberSchema }),
  createInternalMemberHandler,
);
router.post(
  '/:id/members/:userId/reset-password',
  requireRole('owner'),
  invitationEmailLimiter,
  validate({ params: memberParamsSchema }),
  resetInternalMemberPasswordHandler,
);
router.delete(
  '/:id/members/:userId',
  requireRole('owner'),
  validate({ params: memberParamsSchema }),
  removeMemberHandler,
);
router.post(
  '/',
  requireRole('user'),
  validate({ body: createOrganizationSchema }),
  createOrganizationHandler,
);
router.get(
  '/',
  requireRole('manager'),
  validate({ query: listOrganizationsQuerySchema }),
  listOrganizationsHandler,
);
// Business license: the Owner submits it, a Manager approves or rejects it.
router.post(
  '/:id/verification',
  requireRole('owner'),
  paymentLimiter,
  validate({ params: organizationIdParamSchema }),
  businessLicenseUpload.single('file'),
  submitVerificationHandler,
);
router.patch(
  '/:id/verification',
  requireRole('manager'),
  validate({ params: organizationIdParamSchema, body: reviewVerificationSchema }),
  reviewVerificationHandler,
);
// Frees a tax code registered by someone who does not own the company.
router.post(
  '/:id/tax-code/release',
  requireRole('manager'),
  validate({ params: organizationIdParamSchema, body: releaseTaxCodeSchema }),
  releaseTaxCodeHandler,
);
router.get(
  '/:id/verification/document',
  requireRole('manager', 'owner'),
  validate({ params: organizationIdParamSchema }),
  verificationDocumentHandler,
);
router.get(
  '/:id/review-policy/options',
  requireRole('owner', 'staff'),
  validate({ params: organizationIdParamSchema, query: reviewPolicyOptionsQuerySchema }),
  getReviewPolicyOptionsHandler,
);
router.get(
  '/:id/review-policy/history',
  requireRole('owner', 'staff'),
  validate({ params: organizationIdParamSchema, query: reviewPolicyHistoryQuerySchema }),
  getReviewPolicyHistoryHandler,
);
router.get(
  '/:id/review-policy',
  requireRole('owner', 'staff'),
  validate({ params: organizationIdParamSchema }),
  getReviewPolicyHandler,
);
router.put(
  '/:id/review-policy',
  requireRole('owner'),
  validate({ params: organizationIdParamSchema, body: saveReviewPolicySchema }),
  saveReviewPolicyHandler,
);
router.get('/:id', validate({ params: organizationIdParamSchema }), getOrganizationHandler);
router.patch(
  '/:id',
  requireRole('owner'),
  validate({ params: organizationIdParamSchema, body: updateOrganizationSchema }),
  updateOrganizationHandler,
);
router.delete(
  '/:id',
  requireRole('owner'),
  validate({ params: organizationIdParamSchema }),
  deleteOrganizationHandler,
);

export default router;
