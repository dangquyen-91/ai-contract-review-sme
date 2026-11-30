"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { paymentsApi } from "@/lib/api/payments";
import { useSubscriptionPlans } from "@/hooks/subscription/use-subscription-plans";
import { routes } from "@/config/routes";
import { TOP_UP_SECTION_ID } from "@/components/subscription/top-up-packs";

/**
 * What a personal account needs before this review can start. Reviews are not sold one
 * contract at a time: a Free account upgrades, a paid plan buys a top-up pack. A review
 * paid for before this changed is still used.
 */
export function ContractReviewPayment({
  contractId,
  accountId,
}: {
  contractId: string;
  accountId: string;
}) {
  const query = useQuery({
    queryKey: ["contract-review-payment", accountId, contractId],
    queryFn: () => paymentsApi.reviewQuote(contractId),
    retry: false,
    staleTime: 0,
  });
  const quote = query.data;
  const pro = useSubscriptionPlans().data?.find((plan) => plan.code === "personal_pro");
  if (query.isPending)
    return (
      <p role="status" className="mb-4 text-sm text-muted-foreground">
        Đang kiểm tra lượt rà soát…
      </p>
    );
  if (query.error)
    return (
      <div role="alert" className="mb-4 text-sm text-destructive">
        Chưa kiểm tra được lượt rà soát.{" "}
        <Button type="button" variant="link" onClick={() => query.refetch()}>
          Thử lại
        </Button>
      </div>
    );
  if (!quote) return null;
  if (quote.purchaseStatus)
    return (
      <p className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
        {quote.purchaseStatus === "available" && quote.paidUnits
          ? `Lượt rà soát đã thanh toán sẽ được dùng cho phiên bản này${quote.planUnits ? `, cùng ${quote.planUnits} lượt còn lại trong gói` : ""}.${quote.shortfallUnits ? "" : " Bấm Bắt đầu rà soát."}`
          : quote.purchaseStatus === "available"
          ? `Phiên bản này đã thanh toán${quote.planUnits ? `; lần rà soát dùng thêm ${quote.planUnits} lượt còn lại trong gói` : ""}. Bấm Bắt đầu rà soát.`
          : quote.purchaseStatus === "reserved"
            ? "Lần rà soát đã thanh toán đang được xử lý."
            : "Phiên bản này đã có kết quả rà soát được thanh toán."}
      </p>
    );
  if (!quote.upgradeRequired) return null;
  const missing = quote.shortfallUnits ?? quote.units;
  return (
    <section
      aria-label={quote.paidPlan ? "Mua thêm lượt rà soát" : "Nâng cấp gói để rà soát"}
      className="mb-4 space-y-3 rounded-xl border border-blue-200 bg-blue-50/50 p-4 text-sm"
    >
      <p className="font-semibold">
        {quote.paidPlan ? "Gói của bạn đã hết lượt rà soát" : "Gói miễn phí không đủ lượt để rà soát hợp đồng này"}
      </p>
      <p>
        {quote.pageCount} trang = {quote.units} lượt (mỗi lượt tối đa 5 trang)
        {quote.planUnits ? ` · còn ${quote.planUnits} lượt trong gói` : " · không còn lượt trong gói"}
        {quote.paidUnits ? ` · ${quote.paidUnits} lượt đã thanh toán` : ""}
        {` · thiếu ${missing} lượt.`}
      </p>
      {quote.paidPlan ? (
        <>
          <p className="text-xs leading-5 text-muted-foreground">
            Mua thêm lượt để rà soát ngay; lượt mua thêm dùng được đến hết kỳ hiện tại.
          </p>
          <Button asChild>
            <Link href={`${routes.subscription}#${TOP_UP_SECTION_ID}`}>Mua thêm lượt rà soát</Link>
          </Button>
        </>
      ) : (
        <>
          <p className="text-xs leading-5 text-muted-foreground">
            Gói miễn phí không mua thêm lượt được. Nâng cấp để rà soát ngay, hoặc chờ lượt miễn phí được làm mới vào đầu tháng sau.
          </p>
          <Button asChild>
            <Link href="/goi-dich-vu/xac-nhan?plan=personal_pro">
              {pro
                ? `Nâng cấp Personal Pro ${pro.price.toLocaleString("vi-VN")}đ/tháng`
                : "Nâng cấp Personal Pro"}
            </Link>
          </Button>
          {pro && (
            <p className="text-xs text-muted-foreground">
              {pro.analysisLimit} lượt rà soát, {pro.chatLimit} lượt chat, {pro.draftingLimit} lượt soạn mỗi tháng
              {pro.expertSupport ? ", có chuyên gia xác minh kết quả" : ""}.
            </p>
          )}
        </>
      )}
    </section>
  );
}
