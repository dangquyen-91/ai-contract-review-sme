import type { PlanCode, UsageKind } from "./subscription";

export type PaymentAction = "purchase" | "renew" | "upgrade" | "downgrade";
export type PaymentOrder = {
  orderCode: number;
  orgId: string;
  planCode?: PlanCode | null;
  purpose?: "subscription" | "contract_review" | "top_up";
  packCode?: string | null;
  topUpKind?: UsageKind | null;
  topUpUnits?: number | null;
  contractId?: string | null;
  versionId?: string | null;
  pageCount?: number | null;
  reviewUnits?: number | null;
  action: PaymentAction;
  amount: number;
  currency: "VND";
  status: "creating" | "pending" | "paid" | "cancelled" | "expired" | "failed";
  checkoutUrl: string | null;
  qrCode: string | null;
  expiresAt: string;
  paidAt: string | null;
  fulfilledAt: string | null;
  fulfillmentError: string | null;
  providerError: string | null;
};
export type PaymentHistory = { items: PaymentOrder[]; page: number; pageSize: number };
export type ContractReviewQuote = {
  contractId: string; versionId: string; pageCount: number; units: number;
  amount: number; unitPrice: number; currency: "VND"; availableUnits: number; canPurchase: boolean;
  purchaseStatus: "available" | "reserved" | "consumed" | null; openOrderCode: number | null;
  // Chat questions about this contract included with a new purchase, and what earlier purchases have left.
  // An abandoned unpaid order that a new checkout will cancel.
  replacesOrderCode?: number | null;
  includedChat?: number;
  // Units already paid for an earlier version of this contract; `amount` covers only the rest.
  paidUnits?: number;
  // Remaining plan units this review will use, and the units left to pay.
  planUnits?: number;
  shortfallUnits?: number;
  topsUpPaidReview?: boolean;
  // Units are missing: a free plan has to upgrade, a paid plan can buy a top-up pack.
  upgradeRequired?: boolean;
  paidPlan?: boolean;
  contractChat?: { allowance: number; used: number; reserved: number; available: number };
};

export type ManagedPaymentStatus = "fulfilled" | "activating" | "pending" | "cancelled" | "expired" | "failed";
export type ManagedPaymentPurpose = "subscription" | "top_up" | "contract_review";
export type ManagedPaymentInvoice = "requested" | "issued";
export type ManagedPaymentFilters = { status: ManagedPaymentStatus | ""; purpose: ManagedPaymentPurpose | ""; search: string; invoice?: ManagedPaymentInvoice | "" };
/** A VAT invoice the Owner asked for, made out to the organization details of that moment. */
export type InvoiceRequest = {
  requestedAt: string; email: string; buyerName: string; taxCode: string; address: string;
  issuedAt: string | null; invoiceNumber: string | null;
};
/** The receipt of a paid order; it is not a VAT invoice. */
export type PaymentReceipt = {
  order: PaymentOrder;
  buyer: { type: "organization" | "personal"; name: string; taxCode: string | null; address: string | null; email: string | null };
  invoice: InvoiceRequest | null;
  canRequestInvoice: boolean;
};
/** One order in the Manager's read-only history; no payment link or QR code. */
export type ManagedPayment = Pick<
  PaymentOrder,
  "orderCode" | "planCode" | "packCode" | "topUpKind" | "topUpUnits" | "reviewUnits" | "action" | "amount" | "currency" | "status" | "providerError" | "paidAt" | "fulfilledAt"
> & {
  purpose: ManagedPaymentPurpose;
  account: { id: string; type: "organization" | "personal"; name: string };
  createdBy: { name: string; email: string } | null;
  createdAt: string;
  invoiceRequest?: InvoiceRequest | null;
};
export type ManagedPaymentList = { items: ManagedPayment[]; page: number; limit: number; total: number; totalPages: number };
