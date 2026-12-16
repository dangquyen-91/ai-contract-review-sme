import Link from "next/link";
import { Button } from "@/components/ui/button";
import { routes } from "@/config/routes";
import type { OrganizationVerification } from "@/types/organization";

/** Reminds the Owner on the overview until a Manager approves the business license. */
export function VerificationNotice({ verification }: { verification?: OrganizationVerification }) {
  if (!verification || verification.status === "verified") return null;
  const { status, reason } = verification;
  const pending = status === "pending";
  return (
    <section
      aria-label="Xác thực doanh nghiệp"
      className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border px-5 py-4 text-sm leading-6 ${
        status === "rejected" ? "border-rose-200 bg-rose-50 text-rose-950" : pending ? "border-blue-200 bg-blue-50 text-blue-950" : "border-amber-300 bg-amber-50 text-amber-950"
      }`}
    >
      <div className="min-w-0 max-w-3xl">
        <strong>{pending ? "Giấy phép kinh doanh đang chờ duyệt" : status === "rejected" ? "Giấy phép kinh doanh chưa được chấp nhận" : "Tổ chức chưa được xác thực"}</strong>
        {status === "rejected" && reason && <p className="m-0 break-words">Lý do: {reason}</p>}
        <p className="m-0">
          {pending
            ? "7 ngày dùng thử AI bắt đầu từ ngày được duyệt. Trong lúc chờ, bạn vẫn có thể tải hợp đồng lên và mời thành viên."
            : "Gửi giấy phép kinh doanh để dùng AI và mua gói. 7 ngày dùng thử bắt đầu từ ngày được duyệt."}
        </p>
      </div>
      <Button asChild size="sm" variant={pending ? "outline" : "default"}>
        <Link href={routes.settings}>{pending ? "Xem trạng thái" : status === "rejected" ? "Gửi lại giấy phép" : "Gửi giấy phép"}</Link>
      </Button>
    </section>
  );
}
