"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { managedPaymentsApi, paymentsApi } from "@/lib/api/payments";
import { paymentKeys } from "@/lib/query-keys/payments";
import { invitationKeys } from "@/lib/query-keys/invitations";
import { dashboardKeys } from "@/lib/query-keys/dashboard";
import type { ManagedPaymentFilters, PaymentOrder } from "@/types/payment";

export function usePaymentHistory(orgId: string, page = 1) {
  return useQuery({
    queryKey: [...paymentKeys.list(orgId), page],
    queryFn: () => paymentsApi.list(orgId, page),
    enabled: Boolean(orgId),
    retry: false,
  });
}

export function usePaymentOrder(orgId: string, orderCode: number) {
  return useQuery({
    queryKey: paymentKeys.detail(orgId, orderCode),
    queryFn: () => paymentsApi.get(orgId, orderCode),
    enabled: Boolean(orgId && orderCode),
    retry: false,
    // Webhooks update the backend. Poll reads briefly; do not repeatedly mutate or charge.
    refetchInterval: (query) =>
      query.state.data?.fulfilledAt ||
      query.state.error ||
      query.state.dataUpdateCount >= 12 ||
      ["cancelled", "expired", "failed"].includes(
        query.state.data?.status ?? "",
      )
        ? false
        : 5_000,
  });
}

export function usePaymentActions(orgId: string) {
  const client = useQueryClient();
  const remember = async (order: PaymentOrder) => {
    client.setQueryData(paymentKeys.detail(orgId, order.orderCode), order);
    await client.invalidateQueries({ queryKey: paymentKeys.list(orgId) });
    if (order.fulfilledAt)
      await Promise.all([
        client.invalidateQueries({
          queryKey: invitationKeys.subscription(orgId),
        }),
        client.invalidateQueries({
          queryKey: invitationKeys.membersBase(orgId),
        }),
        client.invalidateQueries({ queryKey: dashboardKeys.all }),
      ]);
  };
  const sync = useMutation({
    mutationFn: (code: number) => paymentsApi.sync(orgId, code),
    onSuccess: remember,
  });
  const cancel = useMutation({
    mutationFn: (code: number) => paymentsApi.cancel(orgId, code),
    onSuccess: remember,
  });
  return { sync, cancel };
}

/** Manager: every order on the platform, filtered and paginated on the server. */
export function useManagedPayments(page: number, limit: number, filters: ManagedPaymentFilters) {
  return useQuery({
    queryKey: paymentKeys.managed(page, limit, filters),
    queryFn: ({ signal }) => managedPaymentsApi.list(page, limit, filters, signal),
    placeholderData: keepPreviousData,
  });
}

/** The receipt of a paid order and its VAT invoice request. */
export function usePaymentReceipt(orgId: string, orderCode: number) {
  const client = useQueryClient();
  const key = paymentKeys.receipt(orgId, orderCode);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => paymentsApi.receipt(orgId, orderCode, signal),
    enabled: Boolean(orgId && orderCode),
    retry: false,
  });
  const requestInvoice = useMutation({
    mutationFn: (email: string) => paymentsApi.requestInvoice(orgId, orderCode, email),
    onSuccess: (receipt) => client.setQueryData(key, receipt),
  });
  return { query, requestInvoice };
}

/** Manager: record the number of the VAT invoice issued for a request. */
export function useMarkInvoiceIssued() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ orderCode, invoiceNumber }: { orderCode: number; invoiceNumber: string }) =>
      managedPaymentsApi.markInvoiceIssued(orderCode, invoiceNumber),
    onSuccess: () => client.invalidateQueries({ queryKey: ["payments", "managed"] }),
  });
}
