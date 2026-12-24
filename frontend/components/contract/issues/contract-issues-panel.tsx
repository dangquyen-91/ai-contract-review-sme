"use client";

import { useId, useState } from "react";
import { CircleCheck, ClipboardCheck, RotateCcw, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialogProvider, useConfirm } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useApprovalAction, useClearIssueDecision, useContractIssues, useDecideIssue } from "@/hooks/contracts/use-issues";
import { isApiClientError } from "@/lib/api/client";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import { companyLimitText, formatAmount } from "@/lib/review/criteria-display";
import { NegotiationLetter } from "./negotiation-letter";
import type { ApprovalStatus, ContractApproval, ContractIssue, ContractIssues, IssueDecisionKind, IssuePerson } from "@/types/issues";

const reviewRoles = ["owner", "staff", "user"];

const field = "block min-h-24 w-full resize-y rounded-lg border border-input bg-card px-3 py-2.5 text-sm leading-6 text-foreground outline-none transition-shadow placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-wait disabled:opacity-60 aria-invalid:border-rose-500";

const approvalVariant: Record<ApprovalStatus, "neutral" | "info" | "success" | "danger" | "warning"> = {
  none: "neutral",
  submitted: "info",
  approved: "success",
  rejected: "danger",
  withdrawn: "warning",
  outdated: "warning",
};

type Filter = "all" | "undecided" | "request_change" | "accept_risk" | "needs_review";

const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "undecided", label: "Chưa quyết định" },
  { value: "request_change", label: "Đề nghị sửa đổi" },
  { value: "accept_risk", label: "Chấp nhận rủi ro" },
  { value: "needs_review", label: "Cần xem lại" },
];

function matches(issue: ContractIssue, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "undecided") return !issue.decision;
  if (filter === "needs_review") return Boolean(issue.decision?.needsReview);
  return issue.decision?.decision === filter;
}

function personName(person: IssuePerson) {
  return person?.name ?? "Thành viên đã rời tổ chức";
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Đã có lỗi xảy ra. Vui lòng thử lại.";
}

function observedLine(issue: ContractIssue) {
  if (issue.observed === null) return null;
  const unit = issue.unit ?? undefined;
  const observed = typeof issue.observed === "boolean" ? (issue.observed ? "Có" : "Không") : formatAmount(issue.observed, unit);
  const limit = issue.limit === null ? null : formatAmount(issue.limit, unit);
  return `Hợp đồng ghi: ${observed}${limit ? ` · Ngưỡng: ${limit}` : ""}`;
}

type NoteRequest =
  | { kind: "decision"; issue: ContractIssue; decision: IssueDecisionKind }
  | { kind: "approve" }
  | { kind: "reject" };

function NoteDialog({ request, busy, error, onSubmit, onClose }: {
  request: NoteRequest;
  busy: boolean;
  error: string | null;
  onSubmit: (note: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const initial = request.kind === "decision" && request.issue.decision?.decision === request.decision ? request.issue.decision.note ?? "" : "";
  const [note, setNote] = useState(initial);
  const required = request.kind === "reject" || (request.kind === "decision" && request.decision === "accept_risk");
  const [touched, setTouched] = useState(false);
  const missing = required && !note.trim();

  let title: string;
  let description: string;
  let label: string;
  let confirm: string;
  if (request.kind === "decision") {
    title = `${request.decision === "accept_risk" ? "Chấp nhận rủi ro" : "Đề nghị sửa đổi"} · ${request.issue.code}`;
    description = request.decision === "accept_risk"
      ? "Ghi lý do tổ chức chấp nhận rủi ro này. Lý do được lưu cùng quyết định và hiện trong lượt duyệt nội bộ."
      : "Vấn đề sẽ được đưa vào danh sách đề nghị đối tác sửa đổi. Ghi chú là ghi chú nội bộ, không gửi cho đối tác.";
    label = request.decision === "accept_risk" ? "Lý do chấp nhận rủi ro" : "Ghi chú nội bộ";
    confirm = "Lưu quyết định";
  } else if (request.kind === "approve") {
    title = "Duyệt nội bộ phiên bản này";
    description = "Sau khi duyệt, các quyết định của phiên bản này được khoá lại. Tải phiên bản mới hoặc rà soát lại sẽ làm lượt duyệt hết hiệu lực.";
    label = "Ghi chú khi duyệt";
    confirm = "Duyệt nội bộ";
  } else {
    title = "Từ chối duyệt";
    description = "Ghi lý do để người gửi biết cần xử lý lại điều gì trước khi gửi duyệt lần nữa.";
    label = "Lý do từ chối";
    confirm = "Từ chối";
  }

  function submit() {
    setTouched(true);
    if (missing) return;
    onSubmit(note.trim());
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent busy={busy} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <label htmlFor={id} className="text-sm font-medium text-foreground">
            {label}
            {required ? <span className="ml-1 text-rose-600" aria-hidden="true">*</span> : <span className="ml-2 text-xs font-normal text-muted-foreground">Không bắt buộc</span>}
          </label>
          <textarea
            id={id}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={2000}
            rows={4}
            disabled={busy}
            aria-required={required}
            aria-invalid={touched && missing}
            aria-describedby={touched && missing ? `${id}-error` : undefined}
            className={field}
          />
          {touched && missing && <p id={`${id}-error`} role="alert" className="m-0 text-xs leading-5 text-rose-700">Vui lòng nhập {label.toLowerCase()}.</p>}
          {error && <p role="alert" className="m-0 text-xs leading-5 text-rose-700">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={onClose}>Huỷ</Button>
          <Button variant={request.kind === "reject" ? "destructive" : "default"} loading={busy} onClick={submit}>{confirm}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-lg border border-[#e4e8ef] bg-white px-3 py-2">
      <p className="m-0 text-ui-caption text-muted-foreground">{label}</p>
      <p className={`m-0 text-ui-card font-semibold tabular-nums ${tone ?? "text-foreground"}`}>{value}</p>
    </div>
  );
}

function readinessHint(data: ContractIssues) {
  const { undecided, requestChange, needsReview } = data.readiness;
  const parts = [
    undecided ? `${undecided} vấn đề chưa có quyết định` : null,
    requestChange ? `${requestChange} vấn đề đang đề nghị sửa đổi` : null,
    needsReview ? `${needsReview} quyết định cần xem lại` : null,
  ].filter(Boolean);
  if (!parts.length) return null;
  return `Chưa thể gửi duyệt: còn ${parts.join(", ")}. Mục đề nghị sửa đổi cần được đối tác sửa ở phiên bản sau, hoặc chuyển sang chấp nhận rủi ro nếu tổ chức đồng ý giữ nguyên.`;
}

function ApprovalCard({ data, approval, role, busy, onSubmit, onApprove, onReject }: {
  data: ContractIssues;
  approval: ContractApproval;
  role: string;
  busy: boolean;
  onSubmit: () => void;
  onApprove: () => void;
  onReject: () => void;
}) {
  const canSubmit = (role === "owner" || role === "staff") && !["submitted", "approved"].includes(approval.status);
  const canDecide = role === "owner" && approval.status === "submitted";
  const hint = canSubmit ? readinessHint(data) : null;
  const showDetails = approval.status !== "none";
  return (
    <section aria-labelledby="approval-heading" className="space-y-3 rounded-xl border border-[#e4e8ef] bg-[#fbfcfe] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <ClipboardCheck aria-hidden="true" className="size-5 text-primary" />
          <h3 id="approval-heading" className="m-0 text-ui-card font-semibold">Duyệt nội bộ</h3>
          <Badge variant={approvalVariant[approval.status]}>{approval.label}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSubmit && <Button size="sm" disabled={busy || !data.readiness.ready} onClick={onSubmit}>Gửi duyệt nội bộ</Button>}
          {canDecide && (
            <>
              <Button size="sm" variant="outline" disabled={busy} onClick={onReject}>Từ chối</Button>
              <Button size="sm" disabled={busy} onClick={onApprove}>Duyệt nội bộ</Button>
            </>
          )}
        </div>
      </div>
      {showDetails && (
        <dl className="m-0 grid gap-x-6 gap-y-1 text-ui-meta sm:grid-cols-2">
          {approval.versionNumber !== null && (
            <div><dt className="inline text-muted-foreground">Phiên bản: </dt><dd className="inline font-medium">{approval.versionNumber}</dd></div>
          )}
          {approval.submittedAt && (
            <div><dt className="inline text-muted-foreground">Gửi duyệt: </dt><dd className="inline font-medium">{personName(approval.submittedBy)} · {formatVietnamDateTime(approval.submittedAt)}</dd></div>
          )}
          {approval.decidedAt && (
            <div><dt className="inline text-muted-foreground">{approval.status === "rejected" ? "Từ chối" : "Duyệt"}: </dt><dd className="inline font-medium">{personName(approval.decidedBy)} · {formatVietnamDateTime(approval.decidedAt)}</dd></div>
          )}
          {approval.note && (
            <div className="sm:col-span-2"><dt className="inline text-muted-foreground">Ghi chú: </dt><dd className="inline whitespace-pre-line">{approval.note}</dd></div>
          )}
        </dl>
      )}
      {approval.status === "submitted" && role !== "owner" && (
        <p className="m-0 text-ui-meta text-muted-foreground">Đang chờ chủ sở hữu tổ chức duyệt. Đổi quyết định lúc này sẽ rút lại yêu cầu duyệt.</p>
      )}
      {approval.status === "approved" && (
        <p className="m-0 text-ui-meta text-muted-foreground">Các quyết định của phiên bản {approval.versionNumber} đã được khoá. Tải phiên bản mới hoặc rà soát lại sẽ cần duyệt lại.</p>
      )}
      {hint && <p className="m-0 text-ui-meta text-amber-800">{hint}</p>}
      {approval.acceptedRisks.length > 0 && (
        <div className="space-y-1.5">
          <p className="m-0 text-ui-meta font-semibold">Rủi ro đã chấp nhận khi duyệt ({approval.acceptedRisks.length})</p>
          <ul className="m-0 list-none space-y-1 p-0">
            {approval.acceptedRisks.map((risk) => (
              <li key={`${risk.source}:${risk.code}`} className="text-ui-meta leading-5">
                <span className="font-semibold">{risk.code}</span> · {risk.title}
                {risk.note && <span className="text-muted-foreground"> — {risk.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function IssueRow({ issue, editable, busy, onDecide, onClear }: {
  issue: ContractIssue;
  editable: boolean;
  busy: boolean;
  onDecide: (decision: IssueDecisionKind) => void;
  onClear: () => void;
}) {
  const decision = issue.decision;
  const observed = observedLine(issue);
  return (
    <li className="space-y-2 border-t border-[#eef1f5] px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="m-0 flex min-w-0 flex-wrap items-center gap-2 text-ui font-semibold leading-6">
          <span className="text-muted-foreground">{issue.code}</span>
          <span className="[overflow-wrap:anywhere]">{issue.title}</span>
        </p>
        <Badge variant={issue.outcome === "failed" ? "danger" : "warning"}>{issue.label}</Badge>
      </div>
      <p className="m-0 text-ui-meta text-muted-foreground">{issue.topic}{issue.source === "company" ? " · Chính sách công ty" : ""}</p>
      {issue.reason && <p className="m-0 text-ui-meta leading-5 text-slate-700">{issue.reason}</p>}
      {observed && <p className="m-0 text-ui-meta text-slate-600">{observed}</p>}
      {issue.alsoFailed.map((item) => {
        const limit = companyLimitText(item);
        return (
          <div key={item.code} className="space-y-0.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-ui-meta leading-5 text-amber-900">
            <p className="m-0 font-semibold [overflow-wrap:anywhere]">Cũng không đạt chuẩn công ty: {item.code} · {item.title}</p>
            {limit && <p className="m-0">Ngưỡng công ty: {limit}, chặt hơn ngưỡng chung.</p>}
            {item.policyReason && <p className="m-0 [overflow-wrap:anywhere]">Lý do công ty đặt tiêu chí: {item.policyReason}</p>}
            <p className="m-0">Quyết định cho vấn đề này áp dụng cho cả hai tiêu chí.</p>
          </div>
        );
      })}
      {decision ? (
        <div className="space-y-1 rounded-lg bg-[#f6f8fb] px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={decision.decision === "accept_risk" ? "neutral" : "info"}>{decision.label}</Badge>
            {decision.carried && decision.versionNumber !== null && <Badge variant="outline">Mang từ phiên bản {decision.versionNumber}</Badge>}
            {decision.needsReview && (
              <Badge variant="warning"><TriangleAlert aria-hidden="true" />{decision.needsReviewLabel ?? "Cần xem lại"}</Badge>
            )}
          </div>
          {decision.note && <p className="m-0 whitespace-pre-line text-ui-meta leading-5">{decision.note}</p>}
          <p className="m-0 text-ui-caption text-muted-foreground">{personName(decision.decidedBy)} · {formatVietnamDateTime(decision.decidedAt)}</p>
          {decision.needsReview && editable && (
            <p className="m-0 text-ui-caption text-amber-800">Điều khoản hoặc giá trị đã thay đổi so với lúc quyết định. Chọn lại quyết định để xác nhận.</p>
          )}
        </div>
      ) : (
        <p className="m-0 text-ui-meta font-medium text-amber-800">Chưa có quyết định</p>
      )}
      {editable && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={decision?.decision === "request_change" && !decision.needsReview ? "secondary" : "outline"} disabled={busy} onClick={() => onDecide("request_change")}>Đề nghị sửa đổi</Button>
          <Button size="sm" variant={decision?.decision === "accept_risk" && !decision.needsReview ? "secondary" : "outline"} disabled={busy} onClick={() => onDecide("accept_risk")}>Chấp nhận rủi ro</Button>
          {decision && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onClear}><RotateCcw aria-hidden="true" />Bỏ quyết định</Button>
          )}
        </div>
      )}
    </li>
  );
}

function ClosedList({ data }: { data: ContractIssues }) {
  if (!data.closed.length) return null;
  return (
    <details className="rounded-xl border border-[#e4e8ef] bg-white">
      <summary className="cursor-pointer px-4 py-3 text-ui font-semibold">
        Quyết định không còn áp dụng ({data.closed.length})
        <span className="ml-2 text-ui-meta font-normal text-muted-foreground">Vấn đề đã đạt hoặc không còn được đánh giá ở phiên bản {data.versionNumber}</span>
      </summary>
      <ul className="m-0 list-none border-t border-[#eef1f5] p-0">
        {data.closed.map((item) => (
          <li key={`${item.source}:${item.code}`} className="space-y-1 border-t border-[#eef1f5] px-4 py-2.5 text-ui-meta first:border-t-0">
            <p className="m-0 flex flex-wrap items-center gap-2">
              <CircleCheck aria-hidden="true" className="size-4 text-emerald-600" />
              <span className="font-semibold">{item.code}</span>
              <span className="[overflow-wrap:anywhere]">{item.title}</span>
              <Badge variant="neutral">{item.label}</Badge>
            </p>
            <p className="m-0 text-ui-caption text-muted-foreground">
              {item.versionNumber !== null ? `Quyết định ở phiên bản ${item.versionNumber} · ` : ""}{personName(item.decidedBy)} · {formatVietnamDateTime(item.decidedAt)}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function IssuesContent({ contractId, role }: { contractId: string; role: string }) {
  const query = useContractIssues(contractId);
  const decide = useDecideIssue(contractId);
  const clear = useClearIssueDecision(contractId);
  const approval = useApprovalAction(contractId);
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Filter>("all");
  const [request, setRequest] = useState<NoteRequest | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const busy = decide.isPending || clear.isPending || approval.isPending;

  if (query.isPending) {
    return <div role="status" aria-label="Đang tải vấn đề" className="m-5 h-64 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" />;
  }
  if (query.isError) {
    return (
      <div role="alert" className="m-5 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-ui text-red-900">
        Không tải được danh sách vấn đề. {errorMessage(query.error)}
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Thử lại</Button>
      </div>
    );
  }
  const data = query.data;
  if (!data.available) {
    return (
      <div className="m-5 rounded-xl border border-dashed border-[#cfd9e8] bg-white px-6 py-10 text-center text-ui text-muted-foreground">
        {data.unavailableReason === "CRITERIA_UNAVAILABLE"
          ? `Lượt rà soát của phiên bản ${data.versionNumber} được thực hiện trước khi hệ thống lưu bảng tiêu chí. Rà soát lại để xử lý từng vấn đề.`
          : `Phiên bản ${data.versionNumber} chưa có lượt rà soát hoàn thành. Rà soát phiên bản này để xử lý từng vấn đề.`}
      </div>
    );
  }

  const locked = data.approval?.status === "approved";
  const editable = reviewRoles.includes(role) && !locked;
  const visible = data.issues.filter((issue) => matches(issue, filter));
  const { readiness } = data;

  function closeDialog() {
    setRequest(null);
    setDialogError(null);
  }

  async function withdrawalOk() {
    if (data.approval?.status !== "submitted") return true;
    return confirm({
      title: "Rút lại yêu cầu duyệt?",
      description: "Phiên bản này đang chờ duyệt nội bộ. Đổi quyết định sẽ rút lại yêu cầu duyệt, cần gửi duyệt lại sau khi xong.",
      confirmLabel: "Tiếp tục",
    });
  }

  async function openDecision(issue: ContractIssue, decision: IssueDecisionKind) {
    if (!(await withdrawalOk())) return;
    setDialogError(null);
    setRequest({ kind: "decision", issue, decision });
  }

  async function clearDecision(issue: ContractIssue) {
    const ok = await confirm({
      title: `Bỏ quyết định cho ${issue.code}?`,
      description: data.approval?.status === "submitted"
        ? "Vấn đề sẽ trở về trạng thái chưa quyết định và yêu cầu duyệt nội bộ đang chờ sẽ bị rút lại."
        : "Vấn đề sẽ trở về trạng thái chưa quyết định.",
      confirmLabel: "Bỏ quyết định",
      destructive: true,
    });
    if (!ok) return;
    clear.mutate({ code: issue.code, source: issue.source }, {
      onSuccess: () => toast.success(`Đã bỏ quyết định cho ${issue.code}.`),
      onError: (error) => toast.error("Chưa bỏ được quyết định", { description: errorMessage(error) }),
    });
  }

  function submitApproval() {
    approval.mutate({ action: "submit" }, {
      onSuccess: () => toast.success("Đã gửi duyệt nội bộ."),
      onError: (error) => toast.error("Chưa gửi duyệt được", { description: errorMessage(error) }),
    });
  }

  function submitNote(note: string) {
    if (!request) return;
    const onError = (error: unknown) => {
      if (isApiClientError(error) && ["APPROVAL_LOCKED", "ISSUE_NOT_OPEN", "APPROVAL_NOT_SUBMITTED", "APPROVAL_ALREADY_APPROVED"].includes(error.serverCode ?? "")) {
        closeDialog();
        toast.error("Dữ liệu đã thay đổi", { description: errorMessage(error) });
        return;
      }
      setDialogError(errorMessage(error));
    };
    if (request.kind === "decision") {
      decide.mutate({ code: request.issue.code, source: request.issue.source, decision: request.decision, note: note || undefined }, {
        onSuccess: () => { closeDialog(); toast.success(`Đã lưu quyết định cho ${request.issue.code}.`); },
        onError,
      });
      return;
    }
    approval.mutate({ action: request.kind, note: note || undefined }, {
      onSuccess: () => { closeDialog(); toast.success(request.kind === "approve" ? "Đã duyệt nội bộ phiên bản này." : "Đã từ chối duyệt."); },
      onError,
    });
  }

  return (
    <div className="space-y-4 bg-card p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="m-0 text-ui-section font-semibold">Xử lý vấn đề · Phiên bản {data.versionNumber}</h2>
        <p className="m-0 text-ui-meta text-muted-foreground">
          Mỗi tiêu chí không đạt hoặc không xác minh được là một vấn đề. Chọn đề nghị đối tác sửa đổi, hoặc chấp nhận rủi ro kèm lý do. Quyết định được mang sang phiên bản sau nếu vấn đề vẫn còn.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat label="Vấn đề" value={readiness.total} />
        <Stat label="Chưa quyết định" value={readiness.undecided} tone={readiness.undecided ? "text-amber-700" : undefined} />
        <Stat label="Đề nghị sửa đổi" value={readiness.requestChange} tone={readiness.requestChange ? "text-blue-700" : undefined} />
        <Stat label="Chấp nhận rủi ro" value={readiness.acceptRisk} />
        <Stat label="Cần xem lại" value={readiness.needsReview} tone={readiness.needsReview ? "text-amber-700" : undefined} />
      </div>
      {data.approval && (
        <ApprovalCard
          data={data}
          approval={data.approval}
          role={role}
          busy={busy}
          onSubmit={submitApproval}
          onApprove={() => { setDialogError(null); setRequest({ kind: "approve" }); }}
          onReject={() => { setDialogError(null); setRequest({ kind: "reject" }); }}
        />
      )}
      <NegotiationLetter contractId={contractId} editable={reviewRoles.includes(role)} enabled={readiness.requestChange > 0} />
      {data.issues.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#cfd9e8] bg-white px-6 py-8 text-center text-ui text-muted-foreground">
          Phiên bản này không có tiêu chí nào không đạt hoặc không xác minh được.
        </div>
      ) : (
        <div className="space-y-3">
          <div role="group" aria-label="Lọc vấn đề" className="flex flex-wrap gap-2">
            {filters.map((item) => {
              const count = data.issues.filter((issue) => matches(issue, item.value)).length;
              const selected = item.value === filter;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setFilter(item.value)}
                  className={`rounded-full border px-3 py-1 text-ui-meta font-medium transition-colors ${selected ? "border-primary bg-blue-50 text-primary" : "border-[#dfe4ec] bg-white text-slate-600 hover:border-slate-300"}`}
                >
                  {item.label} <span className="tabular-nums">({count})</span>
                </button>
              );
            })}
          </div>
          {visible.length ? (
            <ul className="m-0 list-none overflow-hidden rounded-xl border border-[#e4e8ef] bg-white p-0">
              {visible.map((issue) => (
                <IssueRow
                  key={`${issue.source}:${issue.code}`}
                  issue={issue}
                  editable={editable}
                  busy={busy}
                  onDecide={(decision) => void openDecision(issue, decision)}
                  onClear={() => void clearDecision(issue)}
                />
              ))}
            </ul>
          ) : (
            <p className="m-0 rounded-xl border border-dashed border-[#cfd9e8] px-4 py-6 text-center text-ui-meta text-muted-foreground">Không có vấn đề nào trong nhóm này.</p>
          )}
        </div>
      )}
      <ClosedList data={data} />
      {request && (
        <NoteDialog
          key={request.kind === "decision" ? `${request.issue.code}:${request.decision}` : request.kind}
          request={request}
          busy={busy}
          error={dialogError}
          onSubmit={submitNote}
          onClose={closeDialog}
        />
      )}
    </div>
  );
}

export function ContractIssuesPanel({ contractId, role }: { contractId: string; role: string }) {
  return (
    <ConfirmDialogProvider>
      <IssuesContent contractId={contractId} role={role} />
    </ConfirmDialogProvider>
  );
}
