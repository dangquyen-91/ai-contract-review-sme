"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { contractTypeLabels } from "@/config/contract-display";
import { ingestionStatuses, legalSourcePublishers, legalSourceStatuses, legalSourceTypes } from "@/config/legal-source-display";
import { useLegalSourceHistory } from "@/hooks/legal-sources/use-legal-sources";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { LegalSourceHistoryAction, LegalSourceHistoryEvent } from "@/types/legal-sources";
import { formatLegalDay } from "./legal-source-ingestion-status";

const actionLabels: Record<LegalSourceHistoryAction, string> = {
  created: "Thêm văn bản",
  part_appended: "Bổ sung tài liệu",
  updated: "Sửa thông tin",
  status_changed: "Đổi tình trạng hiệu lực",
  ingestion_resumed: "Tiếp tục xử lý",
  reparsed: "Phân tích lại",
  content_replaced: "Thay nội dung",
  deleted: "Xóa văn bản",
};

const actionTones: Partial<Record<LegalSourceHistoryAction, "info" | "success" | "warning" | "danger" | "neutral">> = {
  created: "success",
  content_replaced: "warning",
  reparsed: "info",
  status_changed: "warning",
  deleted: "danger",
};

const fieldLabels: Record<string, string> = {
  title: "Tên văn bản",
  citationLabel: "Tên viết tắt khi trích dẫn",
  sourceType: "Loại văn bản",
  status: "Tình trạng hiệu lực",
  documentNumber: "Số hiệu",
  issuingBody: "Cơ quan ban hành",
  issuedDate: "Ngày ban hành",
  effectiveDate: "Ngày hiệu lực",
  expiryDate: "Ngày hết hiệu lực",
  gazette: "Số Công báo",
  origin: "Nguồn văn bản",
  contractTypes: "Áp dụng khi rà soát",
  expectedArticleCount: "Tổng số điều dự kiến",
  textKind: "Văn bản gốc / hợp nhất",
  consolidatedThrough: "Hợp nhất đến",
  code: "Mã nguồn",
};

const crossCheckLabels: Record<string, string> = {
  same: "khớp tệp tham chiếu",
  different: "có điều khác tệp tham chiếu",
  not_required: "không cần tệp tham chiếu",
  missing_reference: "thiếu tệp tham chiếu",
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const num = (value: unknown) => (typeof value === "number" ? value : undefined);
const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

function formatFieldValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "trống";
  if (field === "status" && typeof value === "string") return legalSourceStatuses[value as keyof typeof legalSourceStatuses] ?? value;
  if (field === "sourceType" && typeof value === "string") return legalSourceTypes[value as keyof typeof legalSourceTypes] ?? value;
  if (field === "textKind") return value === "consolidated" ? "Văn bản hợp nhất" : "Văn bản gốc";
  if (field.endsWith("Date") && typeof value === "string") return formatLegalDay(value);
  if (field === "contractTypes" && Array.isArray(value)) return value.length ? value.map((code) => contractTypeLabels[String(code)] ?? String(code)).join(", ") : "trống";
  if (field === "origin" && isRecord(value)) {
    const publisher = legalSourcePublishers[value.publisher as keyof typeof legalSourcePublishers] ?? String(value.publisher ?? "");
    return [publisher, text(value.url)].filter(Boolean).join(" · ");
  }
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}

function changeCounts(details: Record<string, unknown>) {
  const changes = isRecord(details.changes) ? details.changes : undefined;
  if (!changes) return undefined;
  const parts = [`giữ nguyên ${num(changes.unchanged) ?? 0}`, `sửa ${num(changes.changed) ?? 0}`, `thêm ${num(changes.added) ?? 0}`, `bỏ ${num(changes.removed) ?? 0}`];
  const citations = num(changes.removedCitations);
  return `Đoạn tham chiếu: ${parts.join(", ")}${citations ? ` · ${citations} trích dẫn cũ trỏ tới đoạn bị bỏ` : ""}`;
}

function eventLines(event: LegalSourceHistoryEvent): string[] {
  const details = event.details ?? {};
  const cross = text(details.crossCheck);
  switch (event.action) {
    case "created":
      return [
        text(details.fileName) && `Tệp: ${details.fileName}`,
        text(details.documentNumber) && `Số hiệu: ${details.documentNumber}`,
        details.textKind === "consolidated" ? "Văn bản hợp nhất" : undefined,
        isRecord(details.origin) && `Nguồn: ${formatFieldValue("origin", details.origin)}`,
      ].filter(Boolean) as string[];
    case "part_appended":
      return [
        text(details.fileName) && `Tệp: ${details.fileName}`,
        num(details.chunkCount) !== undefined && `${details.chunkCount} đoạn mới${num(details.skippedArticles) ? `, bỏ qua ${details.skippedArticles} điều trùng` : ""}`,
        cross && `Đối chiếu: ${crossCheckLabels[cross] ?? cross}`,
      ].filter(Boolean) as string[];
    case "updated":
    case "status_changed": {
      const changes = isRecord(details.changes) ? details.changes : {};
      return Object.entries(changes).map(([field, change]) => {
        const diff = isRecord(change) ? change : {};
        return `${fieldLabels[field] ?? field}: ${formatFieldValue(field, diff.from)} → ${formatFieldValue(field, diff.to)}`;
      });
    }
    case "ingestion_resumed":
      return [
        num(details.pendingChunks) !== undefined && `${details.pendingChunks} đoạn chờ xử lý`,
        text(details.previousStatus) && `Trạng thái trước: ${ingestionStatuses[details.previousStatus as keyof typeof ingestionStatuses] ?? details.previousStatus}`,
      ].filter(Boolean) as string[];
    case "reparsed":
      return [
        num(details.parts) !== undefined && `Đọc lại ${details.parts} tệp đã lưu`,
        changeCounts(details),
        num(details.warnings) ? `${details.warnings} cảnh báo khi đọc` : undefined,
      ].filter(Boolean) as string[];
    case "content_replaced": {
      const previous = Array.isArray(details.previousFiles) ? details.previousFiles.filter(isRecord) : [];
      return [
        text(details.fileName) && `Tệp mới: ${details.fileName}`,
        previous.length > 0 && `Thay cho: ${previous.map((file) => text(file.fileName) ?? "tệp không tên").join(", ")}`,
        changeCounts(details),
        cross && `Đối chiếu: ${crossCheckLabels[cross] ?? cross}`,
        isRecord(details.origin) && `Nguồn: ${formatFieldValue("origin", details.origin)}`,
      ].filter(Boolean) as string[];
    }
    default:
      return [];
  }
}

export function LegalSourceHistory({ sourceId }: { sourceId: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const query = useLegalSourceHistory(sourceId, page, action, open);
  const data = query.data;
  return (
    <details className="rounded-xl border border-border bg-card" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer p-5 text-ui-section font-semibold">Lịch sử thay đổi</summary>
      <div className="space-y-4 border-t border-border p-5 text-ui">
        <label className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <span className="text-muted-foreground">Loại thay đổi</span>
          <NativeSelect value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} className="sm:max-w-64">
            <option value="">Tất cả</option>
            {(Object.keys(actionLabels) as LegalSourceHistoryAction[]).filter((key) => key !== "deleted").map((key) => <option key={key} value={key}>{actionLabels[key]}</option>)}
          </NativeSelect>
        </label>
        {query.isPending ? <p role="status" className="text-muted-foreground">Đang tải lịch sử…</p>
          : query.isError ? (
            <div role="alert" className="space-y-2">
              <p className="text-destructive">{query.error.message || "Không tải được lịch sử."}</p>
              <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Thử lại</Button>
            </div>
          ) : !data?.items.length ? <p className="text-muted-foreground">Chưa có thay đổi nào{action ? " thuộc loại này" : ""}.</p>
          : (
            <ol className="divide-y divide-border">
              {data.items.map((event) => {
                const lines = eventLines(event);
                return (
                  <li key={event._id} className="space-y-1 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={actionTones[event.action] ?? "neutral"}>{actionLabels[event.action] ?? event.action}</Badge>
                      <span className="text-ui-meta text-muted-foreground">{formatVietnamDateTime(event.createdAt)}</span>
                      <span className="text-ui-meta text-muted-foreground">· {event.actor.name || event.actor.email || "Không rõ người thực hiện"}</span>
                    </div>
                    {lines.length > 0 && <ul className="space-y-0.5 text-ui-meta">{lines.map((line, index) => <li key={index} className="break-words">{line}</li>)}</ul>}
                  </li>
                );
              })}
            </ol>
          )}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-ui-meta text-muted-foreground">Trang {data.page}/{data.totalPages} · {data.total} thay đổi</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1 || query.isFetching} onClick={() => setPage((value) => value - 1)}><ChevronLeft aria-hidden="true" />Trước</Button>
              <Button size="sm" variant="outline" disabled={page >= data.totalPages || query.isFetching} onClick={() => setPage((value) => value + 1)}>Sau<ChevronRight aria-hidden="true" /></Button>
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
