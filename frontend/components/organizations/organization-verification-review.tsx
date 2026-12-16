"use client";

import { useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useReviewVerification } from "@/hooks/organizations/use-organizations";
import { licenseUrl } from "@/lib/organizations/verification";
import type { Organization } from "@/types/organization";
import { VerificationBadge } from "./verification-badge";

const dateTime = (value: string) => new Date(value).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short" });

/** A Manager compares the license with the organization and approves, rejects or withdraws. */
export function OrganizationVerificationReview({ organization, onReviewed }: { organization: Organization; onReviewed: (organization: Organization) => void }) {
  const { verification } = organization;
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const mutation = useReviewVerification(organization.id);
  const verified = verification.status === "verified";
  const submittedAt = verification.submittedAt;

  async function decide(decision: "approve" | "reject") {
    if (!submittedAt) return;
    try {
      const updated = await mutation.mutateAsync({ decision, submittedAt, ...(decision === "reject" ? { reason: reason.trim() } : {}) });
      toast.success(decision === "approve" ? "Đã xác thực tổ chức." : verified ? "Đã thu hồi xác thực." : "Đã từ chối giấy phép.");
      setRejecting(false);
      setReason("");
      onReviewed(updated);
    } catch {
      /* Mutation error is displayed below. */
    }
  }

  return (
    <section aria-label="Xác thực doanh nghiệp" className="rounded-xl border border-[#e2e8f0] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Xác thực doanh nghiệp</h3>
        <VerificationBadge status={verification.status} />
      </div>
      {verification.fileName ? (
        <a href={licenseUrl(organization.id)} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex max-w-full items-center gap-2 text-sm font-medium text-[#2864dc] hover:underline">
          <FileText className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{verification.fileName}</span>
        </a>
      ) : <p className="mt-3 text-sm text-slate-500">Tổ chức chưa gửi giấy phép kinh doanh.</p>}
      <p className="mt-1 text-xs leading-5 text-slate-500">
        {submittedAt && `Gửi lúc ${dateTime(submittedAt)}`}{verification.reviewedAt && ` · Xử lý lúc ${dateTime(verification.reviewedAt)}`}
      </p>
      {verification.reason && <p className="mt-2 break-words text-sm text-slate-600">Lý do: {verification.reason}</p>}
      {verification.status === "pending" && <p className="mt-2 text-sm leading-6 text-slate-600">Đối chiếu tên, mã số thuế và địa chỉ trên giấy phép với thông tin phía trên trước khi duyệt.</p>}
      {rejecting && (
        <label className="mt-3 grid gap-2 text-sm">
          {verified ? "Lý do thu hồi *" : "Lý do từ chối *"}
          <textarea value={reason} maxLength={500} rows={3} disabled={mutation.isPending} onChange={(event) => setReason(event.target.value)}
            placeholder="Ví dụ: Mã số thuế trên giấy phép không khớp." className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring" />
        </label>
      )}
      {mutation.error && <p role="alert" className="mt-3 text-sm text-destructive">{mutation.error.message}</p>}
      {(verification.status === "pending" || verified) && (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {rejecting ? <>
            <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => { setRejecting(false); mutation.reset(); }}>Quay lại</Button>
            <Button size="sm" variant="destructive" loading={mutation.isPending} disabled={reason.trim().length < 5} onClick={() => void decide("reject")}>{verified ? "Xác nhận thu hồi" : "Xác nhận từ chối"}</Button>
          </> : <>
            <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => { setRejecting(true); mutation.reset(); }}>{verified ? "Thu hồi xác thực" : "Từ chối"}</Button>
            {!verified && <Button size="sm" loading={mutation.isPending} onClick={() => void decide("approve")}>Duyệt</Button>}
          </>}
        </div>
      )}
    </section>
  );
}
