"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMarkInvoiceIssued } from "@/hooks/subscription/use-payments";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { InvoiceRequest } from "@/types/payment";

/** "Chờ xuất hoá đơn" or "Đã xuất hoá đơn" under an order's status; nothing when no invoice was asked for. */
export function InvoiceBadge({ invoice }: { invoice?: InvoiceRequest | null }) {
  if (!invoice) return null;
  return invoice.invoiceNumber ? (
    <span className="mt-1 block text-xs text-emerald-700">Đã xuất hoá đơn</span>
  ) : (
    <span className="mt-1 block text-xs font-medium text-amber-700">Chờ xuất hoá đơn</span>
  );
}

/**
 * The Owner's VAT invoice request of an order. LawScan issues the invoice through its
 * e-invoice provider; the Manager records its number here so the Owner can see it.
 */
export function PaymentInvoicePanel({
  orderCode,
  invoice,
  onIssued,
}: {
  orderCode: number;
  invoice: InvoiceRequest;
  onIssued: (invoice: InvoiceRequest) => void;
}) {
  const mark = useMarkInvoiceIssued();
  const [number, setNumber] = useState("");
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = number.trim();
    if (!value) return setError("Vui lòng nhập số hoá đơn.");
    setError("");
    try {
      onIssued(await mark.mutateAsync({ orderCode, invoiceNumber: value }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Chưa ghi nhận được hoá đơn. Vui lòng thử lại.");
    }
  };

  return (
    <section aria-label="Hoá đơn GTGT" className="mt-5 rounded-lg border border-slate-200 p-4 text-sm">
      <h3 className="font-semibold">Hoá đơn GTGT</h3>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        {[
          ["Tên đơn vị", invoice.buyerName],
          ["Mã số thuế", invoice.taxCode],
          ["Địa chỉ", invoice.address],
          ["Email nhận", invoice.email],
          ["Ngày yêu cầu", formatVietnamDateTime(invoice.requestedAt)],
          ["Số hoá đơn", invoice.invoiceNumber ? `${invoice.invoiceNumber} · ${formatVietnamDateTime(invoice.issuedAt)}` : "Chưa xuất"],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="mt-1 break-words font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {!invoice.invoiceNumber && (
        <form className="mt-4" onSubmit={submit} noValidate>
          <label htmlFor={`invoice-number-${orderCode}`} className="block text-xs font-medium">
            Số hoá đơn đã xuất
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <Input
              id={`invoice-number-${orderCode}`}
              value={number}
              maxLength={50}
              placeholder="VD: 0000123"
              aria-invalid={Boolean(error)}
              onChange={(event) => setNumber(event.target.value)}
            />
            <Button type="submit" disabled={mark.isPending}>
              {mark.isPending ? "Đang lưu…" : "Ghi nhận đã xuất"}
            </Button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-red-700">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
