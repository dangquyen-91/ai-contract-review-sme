import { AppError } from '../../errors/AppError';
import { OrganizationModel } from '../../models/organization.model';
import { PaymentModel } from '../../models/payment.model';
import { UserModel } from '../../models/user.model';
import { recordAudit } from '../audit/audit.service';
import { view } from './payment.service';
import { requireSubscriptionAccess } from './subscription.service';

/** A paid order of the account; only its payer (Owner or personal user) can read it. */
async function paidOrder(userId: string, orgId: string, orderCode: number) {
  await requireSubscriptionAccess(userId, orgId, true);
  const order = await PaymentModel.findOne({ orgId, orderCode });
  if (!order) throw AppError.notFound('Không tìm thấy đơn thanh toán.');
  if (!order.paidAt) throw AppError.conflict('Đơn chưa thanh toán nên chưa có biên nhận.', 'PAYMENT_NOT_PAID');
  return order;
}

/** Who paid: the organization with its tax code and address, or the personal account holder. */
async function buyerOf(orgId: string) {
  const organization = await OrganizationModel.findById(orgId).select('name taxCode address').lean();
  if (organization)
    return { type: 'organization' as const, name: organization.name, taxCode: organization.taxCode ?? null, address: organization.address ?? null, email: null };
  const user = await UserModel.findById(orgId).select('name email').lean();
  return { type: 'personal' as const, name: user?.name ?? '', taxCode: null, address: null, email: user?.email ?? null };
}

const invoiceView = (request: InstanceType<typeof PaymentModel>['invoiceRequest']) =>
  request
    ? {
        requestedAt: request.requestedAt,
        email: request.email,
        buyerName: request.buyerName,
        taxCode: request.taxCode,
        address: request.address,
        issuedAt: request.issuedAt ?? null,
        invoiceNumber: request.invoiceNumber ?? null,
      }
    : null;

/**
 * The receipt of a paid order. It is not a VAT invoice: an organization asks for one
 * separately and LawScan issues it through its e-invoice provider.
 */
export async function getPaymentReceipt(userId: string, orgId: string, orderCode: number) {
  const order = await paidOrder(userId, orgId, orderCode);
  const buyer = await buyerOf(orgId);
  // The invoice is made out to the details given when it was requested.
  const invoice = invoiceView(order.invoiceRequest);
  return {
    order: view(order),
    buyer: invoice ? { ...buyer, name: invoice.buyerName, taxCode: invoice.taxCode, address: invoice.address } : buyer,
    invoice,
    canRequestInvoice: buyer.type === 'organization' && !invoice,
  };
}

/** The Owner asks for a VAT invoice of a paid order, made out to the organization. */
export async function requestInvoice(userId: string, orgId: string, orderCode: number, email: string) {
  const order = await paidOrder(userId, orgId, orderCode);
  const buyer = await buyerOf(orgId);
  if (buyer.type !== 'organization')
    throw AppError.badRequest('Hoá đơn GTGT chỉ xuất cho tổ chức có mã số thuế.', 'INVOICE_ORGANIZATION_ONLY');
  if (!buyer.taxCode || !buyer.address)
    throw AppError.badRequest(
      'Vui lòng bổ sung mã số thuế và địa chỉ tổ chức trong phần Quản trị trước khi yêu cầu xuất hoá đơn.',
      'INVOICE_DETAILS_MISSING',
    );
  const requested = await PaymentModel.findOneAndUpdate(
    { _id: order._id, invoiceRequest: null },
    {
      $set: {
        invoiceRequest: { requestedAt: new Date(), requestedBy: userId, email, buyerName: buyer.name, taxCode: buyer.taxCode, address: buyer.address },
      },
    },
    { new: true },
  );
  if (!requested) throw AppError.conflict('Đơn này đã được yêu cầu xuất hoá đơn.', 'INVOICE_ALREADY_REQUESTED');
  await recordAudit({
    action: 'payment.invoice_requested',
    actor: { id: userId, role: 'owner' },
    orgId,
    target: { type: 'payment', id: String(orderCode), label: buyer.name },
    changes: { taxCode: buyer.taxCode, email },
  });
  return getPaymentReceipt(userId, orgId, orderCode);
}

/** A Manager records the VAT invoice issued for a request. */
export async function markInvoiceIssued(managerId: string, orderCode: number, invoiceNumber: string) {
  const order = await PaymentModel.findOneAndUpdate(
    { orderCode, invoiceRequest: { $ne: null }, 'invoiceRequest.issuedAt': null },
    { $set: { 'invoiceRequest.issuedAt': new Date(), 'invoiceRequest.issuedBy': managerId, 'invoiceRequest.invoiceNumber': invoiceNumber } },
    { new: true },
  );
  if (!order) {
    const exists = await PaymentModel.findOne({ orderCode }).select('invoiceRequest').lean();
    if (!exists) throw AppError.notFound('Không tìm thấy đơn thanh toán.');
    throw AppError.conflict(
      exists.invoiceRequest ? 'Hoá đơn của đơn này đã được ghi nhận.' : 'Đơn này chưa có yêu cầu xuất hoá đơn.',
      'INVOICE_NOT_PENDING',
    );
  }
  await recordAudit({
    action: 'payment.invoice_issued',
    actor: { id: managerId, role: 'manager' },
    orgId: String(order.orgId),
    target: { type: 'payment', id: String(orderCode), label: order.invoiceRequest!.buyerName },
    changes: { invoiceNumber },
  });
  return invoiceView(order.invoiceRequest);
}
