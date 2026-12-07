"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePaymentResult } from "@/hooks/subscription/use-payment-result";
import { isFailedPayment, retryPaymentHref } from "@/lib/subscription/payment-state";
import { workspacePath } from "@/lib/routing/workspace-path";
import { PaymentOrderDetails } from "./payment-order-details";
import type { AuthUser } from "@/types/auth";

const reasons = [
  "Tài khoản ngân hàng không đủ số dư hoặc giao dịch bị ngân hàng từ chối.",
  "Chuyển khoản sai số tiền hoặc sai nội dung so với mã QR.",
  "Liên kết thanh toán đã hết hạn trước khi chuyển khoản.",
];

/** A payment payOS reported as failed or expired: nothing was activated. */
export function PaymentFailedStatus({
  user,
  orgId,
  orderCode,
}: {
  user: AuthUser;
  orgId: string;
  orderCode: number;
}) {
  const router = useRouter();
  const { query, order, pending, error, check } = usePaymentResult(orgId, orderCode);
  const failed = order ? isFailedPayment(order) : false;

  // The backend is the source of truth: an order that is not failed shows its own result.
  useEffect(() => {
    if (order && !failed) router.replace(`/payment/result?orderCode=${orderCode}`);
  }, [order, failed, orderCode, router]);

  if (query.isPending || (order && !failed))
    return (
      <section className="mx-auto max-w-2xl rounded-2xl border border-[#dce4ef] bg-white p-6 sm:p-9">
        <p role="status" className="text-sm text-[#61708b]">
          Đang kiểm tra giao dịch…
        </p>
      </section>
    );

  if (query.error || !order)
    return (
      <section role="alert" className="mx-auto max-w-2xl rounded-2xl border border-[#dce4ef] bg-white p-6 sm:p-9">
        <h1 className="text-2xl font-semibold">Chưa xem được giao dịch</h1>
        <p className="mt-3 text-sm leading-6">
          {query.error?.message} Hãy dùng đúng tài khoản tạo đơn.
        </p>
        <Button className="mt-4" disabled={query.isFetching} onClick={() => query.refetch()}>
          Tải lại thông tin
        </Button>
      </section>
    );

  const expired = order.status === "expired";
  return (
    <section className="mx-auto max-w-2xl rounded-2xl border border-[#f3d4d8] bg-white p-6 text-[#080e2f] sm:p-9">
      <span className="grid size-12 place-items-center rounded-2xl bg-[#fff1f2] text-[#c4364b]">
        <CircleAlert className="size-6" aria-hidden="true" />
      </span>
      <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-[#c4364b]">
        Thanh toán LawScan
      </p>
      <h1 role="status" className="mt-2 text-2xl font-semibold text-[#9c2032]">
        {expired ? "Đơn thanh toán đã hết hạn" : "Thanh toán thất bại"}
      </h1>
      <p className="mt-3 text-sm leading-6 text-[#61708b]">
        {expired
          ? "Bạn chưa hoàn tất chuyển khoản trong thời gian cho phép. Gói dịch vụ chưa được kích hoạt."
          : "payOS chưa ghi nhận được khoản thanh toán của đơn này. Gói dịch vụ chưa được kích hoạt."}
      </p>

      <PaymentOrderDetails order={order} email={user.email} />

      {!expired && (
        <div className="mt-5">
          <h2 className="text-sm font-semibold">Nguyên nhân thường gặp</h2>
          <ul className="mt-2 grid gap-1.5 pl-5 text-sm leading-6 text-[#61708b] [list-style:disc]">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-5 rounded-xl bg-[#fff8eb] p-4 text-sm leading-6 text-[#8a5a00]">
        Nếu tài khoản của bạn đã bị trừ tiền, đừng thanh toán lại. Hãy bấm “Kiểm tra lại
        trạng thái” hoặc liên hệ hỗ trợ kèm mã đơn #{order.orderCode}.
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <Button asChild>
          <Link href={retryPaymentHref(order)}>Thanh toán lại</Link>
        </Button>
        <Button variant="outline" disabled={pending} onClick={check}>
          {pending ? "Đang kiểm tra…" : "Kiểm tra lại trạng thái"}
        </Button>
        <Button asChild variant="outline">
          <Link href={workspacePath(user)}>Về tài khoản</Link>
        </Button>
      </div>
    </section>
  );
}
