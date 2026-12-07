"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { workspacePath } from "@/lib/routing/workspace-path";
import { billingAccountId } from "@/lib/subscription/billing-account";
import { PaymentFailedStatus } from "./payment-failed-status";
import { PaymentOrderStatus } from "./payment-order-status";
import type { AuthUser } from "@/types/auth";

export function PaymentResult({
  user,
  orderCode,
  cancelled,
  failed = false,
}: {
  user: AuthUser | null;
  orderCode: number | null;
  cancelled: boolean;
  failed?: boolean;
}) {
  if (!orderCode)
    return (
      <section className="rounded-2xl border border-[#dce4ef] bg-white p-7">
        <h1 className="text-2xl font-semibold">
          Liên kết thanh toán chưa hợp lệ
        </h1>
        <p className="mt-3 text-sm">
          Không tìm thấy mã đơn. Hãy mở lịch sử thanh toán trong trang quản lý
          gói.
        </p>
        <Button asChild className="mt-5">
          <Link href={user ? workspacePath(user) : "/login"}>
            Về tài khoản
          </Link>
        </Button>
      </section>
    );
  const accountId = user && billingAccountId(user);
  if (!user || !accountId) {
    const returnTo = `/payment/${failed ? "failed" : cancelled ? "cancel" : "result"}?orderCode=${orderCode}`;
    return (
      <section className="rounded-2xl border border-[#dce4ef] bg-white p-7">
        <h1 className="text-2xl font-semibold">
          Đăng nhập để xem đơn thanh toán
        </h1>
        <p className="mt-3 text-sm">
          Dùng đúng tài khoản đã tạo đơn #{orderCode}. Không cần chuyển khoản
          thêm.
        </p>
        <Button asChild className="mt-5">
          <Link href={`/login?returnTo=${encodeURIComponent(returnTo)}`}>
            Đăng nhập
          </Link>
        </Button>
      </section>
    );
  }
  if (failed)
    return (
      <PaymentFailedStatus
        key={`${accountId}:${orderCode}`}
        user={user}
        orgId={accountId}
        orderCode={orderCode}
      />
    );
  return (
    <PaymentOrderStatus
      key={`${accountId}:${orderCode}`}
      user={user}
      orgId={accountId}
      orderCode={orderCode}
      cancelled={cancelled}
    />
  );
}
