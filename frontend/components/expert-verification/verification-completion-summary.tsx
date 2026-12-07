import { verificationSummary } from "@/lib/review/verification-summary";
import type { VerifiedFinding } from "@/types/verification-workspace";
import { IssueSummary } from "@/components/review/results/issue-summary";

const verdicts = [
  { key: "confirmed", label: "Xác nhận", dot: "bg-emerald-600" },
  { key: "adjusted", label: "Điều chỉnh", dot: "bg-primary" },
  { key: "rejected", label: "Bác bỏ", dot: "bg-destructive" },
  { key: "added", label: "Bổ sung", dot: "bg-violet-600" },
] as const;

export function VerificationCompletionSummary({ findings }: { findings: VerifiedFinding[] }) {
  const totals = verificationSummary(findings);
  return (
    <section aria-label="Tổng kết kiểm tra" className="space-y-3 rounded-xl border border-border bg-muted/30 p-3">
      <h3 className="m-0 text-ui font-semibold">Tổng kết trước khi hoàn tất</h3>
      <dl className="m-0 grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-card text-ui-meta sm:grid-cols-4">
        {verdicts.map(({ key, label, dot }) => (
          <div key={key} className="flex flex-col-reverse gap-0.5 border-border px-3 py-2.5 [&:not(:first-child)]:border-l max-sm:[&:nth-child(3)]:border-l-0 max-sm:[&:nth-child(n+3)]:border-t">
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${dot}`} />
              {label}
            </dt>
            <dd className="m-0 text-ui-dialog font-semibold tracking-tight tabular-nums text-foreground">
              {totals[key]}
            </dd>
          </div>
        ))}
      </dl>
      <IssueSummary counts={totals.issues} />
      {totals.pending > 0 && <p role="alert" className="m-0 text-ui-meta text-rose-800">Còn {totals.pending} mục chưa xử lý. Kiểm tra lại trước khi hoàn tất.</p>}
      <p className="m-0 text-ui-meta leading-6 text-muted-foreground">Hoàn tất kiểm tra không có nghĩa đã kiểm tra mọi vấn đề của hợp đồng. Các mục bị bác bỏ được giữ trong lịch sử và không tính vào số vấn đề trên.</p>
    </section>
  );
}
