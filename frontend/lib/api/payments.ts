import { apiClient, apiRequest } from "./client";
import type { PaymentAction, PaymentHistory, PaymentOrder, ContractReviewQuote, ManagedPayment, ManagedPaymentFilters, ManagedPaymentList, PaymentReceipt, InvoiceRequest } from "@/types/payment";
import type { PlanCode, TopUpPack } from "@/types/subscription";

const base = (orgId: string) => `/organizations/${orgId}/payments`;
export const paymentsApi = {
  reviewQuote: (contractId: string) => apiRequest<ContractReviewQuote>({ url: `/contracts/${contractId}/review-payment` }),
  createTopUp: (accountId: string, pack: TopUpPack, key: string) => apiRequest<PaymentOrder>({
    url: base(accountId), method: "POST", data: { purpose: "top_up", action: "purchase", packCode: pack.code, expectedAmount: pack.price },
    headers: { "Idempotency-Key": key }, timeout: 35_000,
  }),
  list: (orgId: string, page = 1) => apiRequest<PaymentHistory>({ url: base(orgId), params: { page } }),
  get: (orgId: string, code: number) => apiRequest<PaymentOrder>({ url: `${base(orgId)}/${code}` }),
  create: (orgId: string, input: { planCode: PlanCode; action: PaymentAction }, key: string) =>
    apiRequest<PaymentOrder>({ url: base(orgId), method: "POST", data: input, headers: { "Idempotency-Key": key }, timeout: 35_000 }),
  sync: (orgId: string, code: number) => apiRequest<PaymentOrder>({ url: `${base(orgId)}/${code}/sync`, method: "POST", timeout: 35_000 }),
  cancel: (orgId: string, code: number) => apiRequest<PaymentOrder>({ url: `${base(orgId)}/${code}/cancel`, method: "POST", timeout: 35_000 }),
  receipt: (orgId: string, code: number, signal?: AbortSignal) => apiRequest<PaymentReceipt>({ url: `${base(orgId)}/${code}/receipt`, signal }),
  requestInvoice: (orgId: string, code: number, email: string) =>
    apiRequest<PaymentReceipt>({ url: `${base(orgId)}/${code}/invoice-request`, method: "POST", data: { email } }),
};

/** Read-only payment history across every account, for Managers. */
export const managedPaymentsApi = {
  async list(page: number, limit: number, filters: ManagedPaymentFilters, signal?: AbortSignal): Promise<ManagedPaymentList> {
    const response = await apiClient.get<{ data: ManagedPayment[]; meta: Omit<ManagedPaymentList, "items"> }>(
      "/manager/payments",
      { params: { page, limit, ...filters }, signal },
    );
    return { items: response.data.data, ...response.data.meta };
  },
  /** Records the VAT invoice issued for an Owner request. */
  markInvoiceIssued: (orderCode: number, invoiceNumber: string) =>
    apiRequest<InvoiceRequest>({ url: `/manager/payments/${orderCode}/invoice`, method: "PATCH", data: { invoiceNumber } }),
};
