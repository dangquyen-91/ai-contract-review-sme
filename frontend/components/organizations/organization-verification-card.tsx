"use client";

import { FileText, ShieldCheck } from "lucide-react";
import { licenseUrl } from "@/lib/organizations/verification";
import type { OrganizationVerification } from "@/types/organization";
import { LicenseUploadButton } from "./license-upload-button";
import { VerificationBadge } from "./verification-badge";

const guidance = {
  unverified: "Gửi giấy chứng nhận đăng ký kinh doanh để LawScan xác thực tổ chức. Tên và mã số thuế trên giấy phải khớp với thông tin tổ chức.",
  pending: "LawScan đang kiểm tra giấy phép. Bạn có thể gửi lại tệp khác trong lúc chờ duyệt.",
  verified: "Tổ chức đã được xác thực. Nếu đổi tên hoặc mã số thuế, bạn cần gửi lại giấy phép để duyệt lại.",
  rejected: "Giấy phép chưa được chấp nhận. Vui lòng xem lý do và gửi lại.",
};

/** The Owner sends the business license and follows the Manager's decision. */
export function OrganizationVerificationCard({ organizationId, verification }: { organizationId: string; verification: OrganizationVerification }) {
  const { status } = verification;

  return (
    <section aria-labelledby="organization-verification-heading" className="mt-5 rounded-[14px] border border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center gap-3">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
            <h2 id="organization-verification-heading" className="text-sm font-semibold">Xác thực doanh nghiệp</h2>
            <VerificationBadge status={status} />
          </div>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{guidance[status]}</p>
          {status !== "verified" && <p className="mt-1 text-sm leading-6 text-muted-foreground">Cần xác thực để dùng AI và mua gói; 7 ngày dùng thử bắt đầu từ ngày được duyệt. Nhận tệp PDF, PNG hoặc JPG, tối đa 10 MB.</p>}
          {status === "rejected" && verification.reason && <p className="mt-3 break-words rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm"><strong>Lý do:</strong> {verification.reason}</p>}
          {verification.fileName && (
            <a href={licenseUrl(organizationId)} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex max-w-full items-center gap-2 text-sm font-medium text-primary hover:underline">
              <FileText className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{verification.fileName}</span>
            </a>
          )}
        </div>
        {status !== "verified" && <LicenseUploadButton organizationId={organizationId} status={status} />}
      </div>
    </section>
  );
}
