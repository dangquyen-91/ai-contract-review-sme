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
} from '../controllers/organization.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { listOrganizationActivityHandler } from '../controllers/activity.controller';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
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
