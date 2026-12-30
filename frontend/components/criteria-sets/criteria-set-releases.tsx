"use client";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCriteriaSetReleases } from "@/hooks/criteria-sets/use-criteria-set-releases";
import { criteriaSetReleasePath, criteriaSetsPath } from "@/config/criteria-sets";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { CriteriaSetReleaseSummary } from "@/types/criteria-sets";

export function ReleaseStatusBadge({ release }: { release: Pick<CriteriaSetReleaseSummary, "status"> }) {
  return release.status === "active" ? <Badge variant="success">Đang áp dụng</Badge> : <Badge variant="neutral">Đã được thay</Badge>;
}

export function VerificationNote({ release }: { release: CriteriaSetReleaseSummary }) {
  const verification = release.verification;
  if (!verification) return <span className="text-xs text-slate-500">Chưa xác minh điều luật</span>;
  return (
    <span className={`text-xs ${verification.unverifiedRefs ? "text-amber-700" : "text-slate-500"}`}>
      {verification.verifiedLegalRefs}/{verification.legalRefs} điều luật xác minh được
      {verification.unverifiedRefs ? ` · ${verification.unverifiedRefs} cần xem lại` : ""} · kiểm tra{" "}
      {formatVietnamDateTime(verification.checkedAt)}
    </span>
  );
}

export function CriteriaSetReleases() {
  const releases = useCriteriaSetReleases();
  return (
    <div className="space-y-6">
      <Button variant="ghost" asChild>
        <Link href={criteriaSetsPath}>
          <ArrowLeft size={16} /> Bộ tiêu chí rà soát
        </Link>
      </Button>
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">Lịch sử</p>
        <h1 className="mt-2 text-3xl font-bold">Phiên bản bộ tiêu chí</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
          Mỗi lần áp dụng tạo một phiên bản không sửa được. Lượt rà soát ghi lại phiên bản đã dùng, nên kết quả cũ vẫn giải
          thích được dù tiêu chí đã đổi. Có thể áp dụng lại một phiên bản cũ nếu phiên bản mới có vấn đề.
        </p>
      </header>
      {releases.error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {releases.error.message}
        </p>
      )}
      {releases.isPending ? (
        <p className="py-12 text-center text-slate-500">Đang tải…</p>
      ) : (
        <ol className="space-y-2">
          {(releases.data ?? []).map((release) => (
            <li key={release.id}>
              <Link
                href={criteriaSetReleasePath(release.id)}
                className="grid gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 transition hover:border-blue-300 hover:bg-blue-50/40 md:grid-cols-[8rem_1fr_auto] md:items-center"
              >
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold">{release.version}</span>
                  <ReleaseStatusBadge release={release} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-700">{release.notes || "Không có ghi chú"}</p>
                  <p className="text-xs text-slate-500">
                    Áp dụng {formatVietnamDateTime(release.publishedAt)} · {release.stats.approvedChecks}/{release.stats.checks} tiêu chí đang
                    dùng · <VerificationNote release={release} />
                  </p>
                </div>
                <ArrowRight size={16} className="hidden text-slate-400 md:block" />
              </Link>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
