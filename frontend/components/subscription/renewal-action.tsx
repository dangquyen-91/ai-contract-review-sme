"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { PlanCode, RenewalState } from "@/types/subscription";

const date = (value: string) =>
  new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

/**
 * One renewal action for the next period, following the server's renewal state:
 * payable in the last 7 days of the period or within 3 days after it ended, once,
 * for the current plan or the lower plan a scheduled downgrade selected.
 */
export function RenewalAction({
  renewal,
  planName,
}: {
  renewal?: RenewalState;
  planName: (code: PlanCode) => string;
}) {
  if (!renewal || renewal.status === "none" || !renewal.planCode) return null;
  const next = planName(renewal.planCode);
  if (renewal.offSale)
    return (
      <p className="text-muted-foreground">
        {next} đã ngừng bán nên không gia hạn được. Gói hiện tại dùng đến hết ngày <strong className="font-semibold text-foreground">{date(renewal.dueAt!)}</strong>; hãy chọn gói khác để tiếp tục.
      </p>
    );
  if (!renewal.payable)
    return (
      <p className="text-muted-foreground">
        Khi kỳ hiện tại kết thúc ngày <strong className="font-semibold text-foreground">{date(renewal.dueAt!)}</strong>, tài khoản chuyển về <strong className="font-semibold text-foreground">{next}</strong>.
      </p>
    );
  if (renewal.status === "renewed")
    return <p className="text-muted-foreground">Đã gia hạn kỳ tiếp theo.</p>;
  if (renewal.status === "not_open")
    return (
      <p className="text-muted-foreground">
        Gia hạn <strong className="font-semibold text-foreground">{next}</strong> được mở từ ngày <strong className="font-semibold text-foreground">{date(renewal.opensAt!)}</strong> (7 ngày trước khi hết hạn).
      </p>
    );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button asChild>
        <Link href={`/pricing/confirm?plan=${renewal.planCode}`}>Gia hạn {next}</Link>
      </Button>
      <span className={renewal.status === "grace" ? "text-amber-700" : "text-muted-foreground"}>
        {renewal.status === "grace"
          ? `Gói đã hết hạn; gia hạn trước ngày ${date(renewal.graceUntil!)} để giữ gói.`
          : `Hết hạn ngày ${date(renewal.dueAt!)}.`}
      </span>
    </div>
  );
}
