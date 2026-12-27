import Link from "next/link";
import { routes } from "@/config/routes";
import type { OrganizationVerification } from "@/types/organization";
import { LicenseUploadButton } from "./license-upload-button";

/** Reminds the Owner on the overview until a Manager approves the business license. */
export function VerificationNotice({ organizationId, verification }: { organizationId: string; verification?: OrganizationVerification }) {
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
        {!pending && (
          <p className="m-0">
            Tên và mã số thuế trên giấy phải khớp với <Link href={routes.settings} className="font-semibold underline underline-offset-2">thông tin tổ chức</Link>. Nhận tệp PDF, PNG hoặc JPG, tối đa 10 MB.
          </p>
        )}
      </div>
      {pending ? (
        <Link href={routes.settings} className="font-semibold underline underline-offset-2">Xem trạng thái</Link>
      ) : (
        <LicenseUploadButton organizationId={organizationId} status={status} />
      )}
    </section>
  );
}
