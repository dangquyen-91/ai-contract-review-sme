"use client";

import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useReviewPolicyHistory } from "@/hooks/organizations/use-review-policy";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { PolicyRuleSummary, ReviewPolicyHistoryEvent } from "@/types/review-policy";

const formatNumber = (value: number) => value.toLocaleString("vi-VN");

function requirement(rule: PolicyRuleSummary) {
  const { test } = rule;
  const field = rule.fieldLabel ?? test.field ?? "";
  const measured = field.replace(/\s+(tối đa|tối thiểu)$/u, "");
  const limit = `${formatNumber(test.limit ?? 0)}${rule.unit ?? ""}`;
  switch (test.kind) {
    case "at_most":
      return `${measured} tối đa ${limit}`;
    case "at_least":
      return `${measured} tối thiểu ${limit}`;
    case "stated":
      return `Phải ghi rõ: ${field}`;
    case "is_true":
      return `Phải có: ${field}`;
    case "is_false":
      return `Không được có: ${field}`;
    case "clause_present":
      return `Phải có điều khoản ${rule.clauseTypeName ?? test.clauseType ?? ""}`;
  }
}

const partyText = (rule: PolicyRuleSummary) => (rule.party ? `Khi công ty là ${rule.partyName ?? rule.party}` : "Mọi bên");
const contractTypeText = (rule: PolicyRuleSummary) => rule.contractTypeName ?? rule.contractType;
const quoted = (value?: string) => (value ? `“${value}”` : "trống");

function differences(before: PolicyRuleSummary, after: PolicyRuleSummary) {
  const lines: string[] = [];
  if (before.contractType !== after.contractType) lines.push(`Loại hợp đồng: ${contractTypeText(before)} → ${contractTypeText(after)}`);
  if ((before.party ?? "") !== (after.party ?? "")) lines.push(`Bên áp dụng: ${partyText(before)} → ${partyText(after)}`);
  const beforeRequirement = requirement(before);
  const afterRequirement = requirement(after);
  if (beforeRequirement !== afterRequirement) lines.push(`Yêu cầu: ${beforeRequirement} → ${afterRequirement}`);
  if ((before.baseCheck ?? "") !== (after.baseCheck ?? "")) {
    lines.push(`Siết từ tiêu chí chung: ${before.baseCheck ?? "không"} → ${after.baseCheck ?? "không"}`);
  }
  if (before.title !== after.title) lines.push(`Tên: ${quoted(before.title)} → ${quoted(after.title)}`);
  if ((before.reason ?? "") !== (after.reason ?? "")) lines.push(`Lý do: ${quoted(before.reason)} → ${quoted(after.reason)}`);
  return lines;
}

function RuleHeading({ rule }: { rule: PolicyRuleSummary }) {
  return (
    <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 leading-6">
      <code className="font-mono text-ui-meta font-semibold text-slate-500">{rule.code}</code>
      <span className="font-medium [overflow-wrap:anywhere]">{rule.title}</span>
      <span className="text-ui-meta text-muted-foreground">· {contractTypeText(rule)} · {partyText(rule)}</span>
    </p>
  );
}

function RuleDetail({ rule }: { rule: PolicyRuleSummary }) {
  return (
    <ul className="m-0 list-none space-y-0.5 p-0 text-ui-meta text-slate-700">
      <li className="[overflow-wrap:anywhere]">Yêu cầu: {requirement(rule)}{rule.baseCheck ? ` (siết từ ${rule.baseCheck})` : ""}</li>
      {rule.reason && <li className="[overflow-wrap:anywhere]">Lý do: {rule.reason}</li>}
    </ul>
  );
}

function ChangeItem({ tone, label, children }: { tone: "success" | "warning" | "danger"; label: string; children: ReactNode }) {
  return (
    <li className="grid gap-1 sm:grid-cols-[72px_minmax(0,1fr)] sm:gap-3">
      <div>
        <Badge variant={tone}>{label}</Badge>
      </div>
      <div className="min-w-0 space-y-0.5">{children}</div>
    </li>
  );
}

function EventItem({ event }: { event: ReviewPolicyHistoryEvent }) {
  const actor = event.actor.name || event.actor.email || "Thành viên đã rời tổ chức";
  return (
    <li className="space-y-2.5 py-4 first:pt-0 last:pb-0">
      <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-ui-meta text-muted-foreground">
        <span className="font-semibold text-foreground">{formatVietnamDateTime(event.createdAt)}</span>
        <span>· {actor}</span>
        {event.revision !== null && <span>· Lần lưu thứ {event.revision}</span>}
        {event.ruleCount !== null && <span>· Còn {event.ruleCount} tiêu chí</span>}
      </p>
      {event.detailed ? (
        <ul className="m-0 list-none space-y-3 p-0 text-ui">
          {event.added.map((rule) => (
            <ChangeItem key={`added-${rule.code}`} tone="success" label="Thêm">
              <RuleHeading rule={rule} />
              <RuleDetail rule={rule} />
            </ChangeItem>
          ))}
          {event.changed.map(({ before, after }) => (
            <ChangeItem key={`changed-${after.code}`} tone="warning" label="Sửa">
              <RuleHeading rule={after} />
              <ul className="m-0 list-none space-y-0.5 p-0 text-ui-meta text-slate-700">
                {differences(before, after).map((line) => (
                  <li key={line} className="[overflow-wrap:anywhere]">{line}</li>
                ))}
              </ul>
            </ChangeItem>
          ))}
          {event.removed.map((rule) => (
            <ChangeItem key={`removed-${rule.code}`} tone="danger" label="Xoá">
              <RuleHeading rule={rule} />
              <RuleDetail rule={rule} />
            </ChangeItem>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-ui-meta text-slate-700">Đã lưu chính sách. Lần lưu này diễn ra trước khi hệ thống ghi chi tiết thay đổi.</p>
      )}
    </li>
  );
}

export function ReviewPolicyHistory({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const query = useReviewPolicyHistory(orgId, page, open);
  const data = query.data;

  return (
    <details className="rounded-[14px] border border-[#e4e8ef] bg-white" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer px-4 py-3 text-ui font-semibold">Lịch sử thay đổi chính sách</summary>
      <div className="space-y-4 border-t border-[#e4e8ef] p-4 text-ui">
        {query.isPending ? (
          <p role="status" className="m-0 text-muted-foreground">Đang tải lịch sử…</p>
        ) : query.isError ? (
          <div role="alert" className="space-y-2">
            <p className="m-0 text-destructive">{query.error.message || "Không tải được lịch sử."}</p>
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Thử lại</Button>
          </div>
        ) : !data?.items.length ? (
          <p className="m-0 text-muted-foreground">Chưa có thay đổi nào.</p>
        ) : (
          <ol className="m-0 list-none divide-y divide-[#eef1f5] p-0">
            {data.items.map((event) => (
              <EventItem key={event._id} event={event} />
            ))}
          </ol>
        )}
        {data && data.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-ui-meta text-muted-foreground">Trang {data.page}/{data.totalPages} · {data.total} lần lưu</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1 || query.isFetching} onClick={() => setPage((value) => value - 1)}>
                <ChevronLeft aria-hidden="true" />Trước
              </Button>
              <Button size="sm" variant="outline" disabled={page >= data.totalPages || query.isFetching} onClick={() => setPage((value) => value + 1)}>
                Sau<ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
