"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { reviewBlockedMessage, type ReviewBlockReason } from "@/lib/review/review-failure";
import { useReviewAllowance } from "@/hooks/review/use-review-allowance";
import { TOP_UP_HREF } from "@/lib/subscription/quota-error";

export function ReviewBlockedNotice({ reason, role, accountId }: { reason: ReviewBlockReason; role: string; accountId?: string }) {
  const canManagePlan = role === "owner" || role === "user";
  // Top-up packs are sold to paid plans only; a free plan has to upgrade.
  const subscription = useReviewAllowance(canManagePlan && reason === "quota" ? accountId : undefined).data;
  const canTopUp = (subscription?.plan?.price ?? 0) > 0;
  const billing = reason === "quota" || reason === "plan";
  const canVerify = reason === "verification" && role === "owner";
  return <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-ui leading-6 text-amber-950">
    <div className="flex items-start gap-2"><Icon name="lock" className="mt-1 size-4 shrink-0" /><strong>{reason === "quota" ? "Đã hết lượt rà soát" : reason === "plan" ? "Chưa có gói AI hoạt động" : reason === "verification" ? "Tổ chức chưa được xác thực" : "Chưa có quyền rà soát"}</strong></div>
    <p className="mb-0 mt-2">{reviewBlockedMessage(reason)}</p>
    <p className="mb-0 mt-2">{canVerify ? "Gửi giấy phép kinh doanh ở trang Quản trị. Sau khi được duyệt, bạn tiếp tục trên hợp đồng đã lưu." : reason === "verification" ? "Liên hệ Chủ tổ chức để gửi giấy phép kinh doanh. Bạn không cần tải lại tệp." : billing && canManagePlan ? (reason === "quota" ? (canTopUp ? "Bạn có thể mua thêm lượt dùng ngay trong kỳ, nâng cấp gói hoặc chờ kỳ tiếp theo, rồi tiếp tục trên hợp đồng đã lưu." : subscription ? "Gói miễn phí không mua thêm lượt được. Hãy nâng cấp gói hoặc chờ kỳ tiếp theo, rồi tiếp tục trên hợp đồng đã lưu." : "Bạn có thể nâng cấp gói hoặc chờ kỳ tiếp theo, rồi tiếp tục trên hợp đồng đã lưu.") : "Bạn có thể xem gói dịch vụ hoặc chờ kỳ hạn mức tiếp theo, rồi tiếp tục trên hợp đồng đã lưu.") : "Liên hệ Chủ tổ chức để kiểm tra hạn mức hoặc quyền truy cập. Bạn không cần tải lại tệp."}</p>
    <div className="mt-3 flex flex-wrap gap-2">
      {reason === "quota" && canManagePlan && canTopUp && <Button asChild size="sm"><Link href={TOP_UP_HREF}>Mua thêm lượt</Link></Button>}
      {billing && canManagePlan && <Button asChild size="sm" variant={reason === "quota" && canTopUp ? "outline" : "default"}><Link href="/pricing">{reason === "quota" && !canTopUp ? "Nâng cấp gói" : "Xem gói dịch vụ"}</Link></Button>}
      {canVerify && <Button asChild size="sm"><Link href="/settings">Gửi giấy phép</Link></Button>}
      <Button asChild variant="outline" size="sm"><Link href={role === "administrator" ? "/admin" : "/contract"}>{role === "administrator" ? "Về dashboard" : "Về danh sách hợp đồng"}</Link></Button>
    </div>
  </div>;
}
