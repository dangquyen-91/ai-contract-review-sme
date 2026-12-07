"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePaymentReceipt } from "@/hooks/subscription/use-payments";
import { paymentItemLabel } from "@/lib/subscription/payment-labels";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import { formatMoney } from "@/lib/subscription/subscription-plans";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
      <dt className="text-[#64748b]">{label}</dt>
      <dd className="text-right font-medium text-[#080e2f]">{children}</dd>
    </div>
  );
}

/** The receipt of a paid order, and the VAT invoice request of an organization. */
export function PaymentReceiptView({
  email: buyerEmail,
  orgId,
  orderCode,
  embedded = false,
}: {
  /** Suggested address for the VAT invoice. */
  email: string;
  orgId: string;
  orderCode: number;
  /** Shown inside a dialog: no page frame and no links to other pages. */
  embedded?: boolean;
}) {
  const frame = embedded
    ? "text-[#080e2f]"
    : "mx-auto max-w-2xl rounded-2xl border border-[#dce4ef] bg-white p-6 text-[#080e2f] sm:p-9 print:border-0 print:p-0";
  const { query, requestInvoice } = usePaymentReceipt(orgId, orderCode);
  const [email, setEmail] = useState(buyerEmail);
  const [formError, setFormError] = useState("");
  const receipt = query.data;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = email.trim();
    if (!EMAIL.test(value)) return setFormError("Vui lòng nhập email nhận hoá đơn hợp lệ.");
    setFormError("");
    try {
      await requestInvoice.mutateAsync(value);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Chưa gửi được yêu cầu. Vui lòng thử lại.");
    }
  };

  if (query.isPending)
    return (
      <section className={embedded ? "" : "mx-auto max-w-2xl rounded-2xl border border-[#dce4ef] bg-white p-7"}>
        <p role="status" className="text-sm">Đang tải biên nhận…</p>
      </section>
    );
  if (query.error || !receipt)
    return (
      <section role="alert" className={embedded ? "" : "mx-auto max-w-2xl rounded-2xl border border-[#dce4ef] bg-white p-7"}>
        <h1 className="text-2xl font-semibold">Chưa xem được biên nhận</h1>
        <p className="mt-3 text-sm leading-6">{query.error?.message ?? "Vui lòng thử lại."}</p>
        {embedded ? (
          <Button variant="outline" className="mt-5" disabled={query.isFetching} onClick={() => query.refetch()}>
            Thử lại
          </Button>
        ) : (
          <Button asChild variant="outline" className="mt-5">
            <Link href={`/payment/result?orderCode=${orderCode}`}>Xem đơn thanh toán</Link>
          </Button>
        )}
      </section>
    );

  const { order, buyer, invoice } = receipt;
  return (
    <section className={frame}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0066ff]">LawScan</p>
          <h1 className="mt-2 text-2xl font-semibold">Biên nhận thanh toán</h1>
          <p className="mt-1 text-sm text-[#64748b]">Đơn #{order.orderCode}</p>
        </div>
        {!embedded && (
          <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
            In biên nhận
          </Button>
        )}
      </div>

      <h2 className="mt-7 text-sm font-semibold">Bên mua</h2>
      <dl className="mt-2 divide-y divide-[#edf1f7] text-sm">
        <Row label={buyer.type === "organization" ? "Tổ chức" : "Họ tên"}>{buyer.name || "—"}</Row>
        {buyer.type === "organization" ? (
          <>
            <Row label="Mã số thuế">{buyer.taxCode || "Chưa cập nhật"}</Row>
            <Row label="Địa chỉ">{buyer.address || "Chưa cập nhật"}</Row>
          </>
        ) : (
          <Row label="Email">{buyer.email || "—"}</Row>
        )}
      </dl>

      <h2 className="mt-6 text-sm font-semibold">Thanh toán</h2>
      <dl className="mt-2 divide-y divide-[#edf1f7] text-sm">
        <Row label="Nội dung">{paymentItemLabel(order)}</Row>
        <Row label="Số tiền">
          <span className="tabular-nums">{formatMoney(order.amount)}</span>
        </Row>
        <Row label="Phương thức">Chuyển khoản qua payOS</Row>
        <Row label="Ngày thanh toán">{formatVietnamDateTime(order.paidAt)}</Row>
      </dl>
      <p className="mt-4 text-xs leading-5 text-[#64748b]">
        Biên nhận xác nhận LawScan đã nhận tiền, không thay thế hoá đơn giá trị gia tăng (GTGT).
      </p>

      <div className="mt-6 rounded-xl bg-[#f5f8fc] p-4 text-sm print:hidden">
        <h2 className="font-semibold">Hoá đơn GTGT</h2>
        {invoice ? (
          invoice.invoiceNumber ? (
            <p className="mt-2 leading-6">
              Đã xuất hoá đơn số <strong>{invoice.invoiceNumber}</strong> ngày {formatVietnamDateTime(invoice.issuedAt)}, gửi tới{" "}
              <span className="break-all">{invoice.email}</span>.
            </p>
          ) : (
            <p className="mt-2 leading-6">
              Đã gửi yêu cầu ngày {formatVietnamDateTime(invoice.requestedAt)}. Hoá đơn sẽ được gửi tới{" "}
              <span className="break-all">{invoice.email}</span> sau khi LawScan xuất.
            </p>
          )
        ) : receipt.canRequestInvoice ? (
          <form className="mt-2" onSubmit={submit} noValidate>
            <p className="leading-6 text-[#475569]">
              Hoá đơn được xuất theo tên, mã số thuế và địa chỉ tổ chức ở trên. Mỗi đơn chỉ yêu cầu được một lần.
            </p>
            <label htmlFor="invoice-email" className="mt-3 block text-xs font-medium">
              Email nhận hoá đơn
            </label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <Input
                id="invoice-email"
                type="email"
                value={email}
                maxLength={254}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={Boolean(formError)}
                className="bg-white"
              />
              <Button type="submit" disabled={requestInvoice.isPending}>
                {requestInvoice.isPending ? "Đang gửi…" : "Yêu cầu xuất hoá đơn"}
              </Button>
            </div>
            {formError && (
              <p role="alert" className="mt-2 text-xs text-red-700">
                {formError}
              </p>
            )}
          </form>
        ) : (
          <p className="mt-2 leading-6 text-[#475569]">
            Hoá đơn GTGT chỉ xuất cho tổ chức có mã số thuế. Tài khoản cá nhân dùng biên nhận này làm chứng từ thanh toán.
          </p>
        )}
      </div>

      {!embedded && (
        <div className="mt-6 flex flex-wrap gap-3 print:hidden">
          <Button asChild variant="outline">
            <Link href={`/payment/result?orderCode=${order.orderCode}`}>Xem đơn thanh toán</Link>
          </Button>
        </div>
      )}
    </section>
  );
}
