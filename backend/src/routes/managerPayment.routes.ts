import { Router } from 'express';
import { requireAuth } from '../middlewares/auth.middleware';
import { requireRole } from '../middlewares/rbac.middleware';
import { validate } from '../middlewares/validate.middleware';
import { invoiceIssuedSchema, managerPaymentListSchema, managerPaymentParamsSchema } from '../validations/payment.validation';
import { listAllPaymentsHandler, markInvoiceIssuedHandler } from '../controllers/payment.controller';

// Payment history across every account, and VAT invoices to issue, for Managers.
const router = Router();
router.use(requireAuth, requireRole('manager'));
router.get('/', validate({ query: managerPaymentListSchema }), listAllPaymentsHandler);
// Records the VAT invoice issued for an Owner's request.
router.patch('/:orderCode/invoice', validate({ params: managerPaymentParamsSchema, body: invoiceIssuedSchema }), markInvoiceIssuedHandler);

export default router;
