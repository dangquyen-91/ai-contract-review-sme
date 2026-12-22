"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { legalSourcesApi, type LegalFileKind } from "@/lib/api/legal-sources";
import { legalContentErrorMessage } from "@/lib/legal-sources/legal-content-errors";
import type { LegalSourcePartDetail } from "@/types/legal-sources";
import { legalExtractionLabels } from "./legal-source-content-preview";
import { formatLegalDay } from "./legal-source-ingestion-status";

function formatSize(bytes?: number) {
  if (!bytes) return "";
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function useFileDownload(sourceId: string) {
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  async function open(kind: LegalFileKind, index: number) {
    const key = `${kind}-${index}`;
    if (pendingKey) return;
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    setPendingKey(key);
    try {
      const link = await legalSourcesApi.fileLink(sourceId, kind, index);
      if (tab) tab.location.href = link.url;
      else window.location.assign(link.url);
    } catch (error) {
      tab?.close();
      toast.error(legalContentErrorMessage(error, "Không mở được tệp đã lưu."));
    } finally { setPendingKey(null); }
  }
  return { pendingKey, open };
}

function PartItem({ part, index, previous, download }: {
  part: LegalSourcePartDetail;
  index: number;
  previous: boolean;
  download: ReturnType<typeof useFileDownload>;
}) {
  const fileKind: LegalFileKind = previous ? "previous" : "part";
  const referenceKind: LegalFileKind = previous ? "previous-reference" : "part-reference";
  const cross = part.crossCheck;
  return (
    <li className="space-y-2 py-3 text-ui">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 break-words font-semibold">{part.fileName || `Tài liệu ${index + 1}`}</p>
        <div className="flex flex-wrap gap-2">
          {part.hasFile ? (
            <Button size="sm" variant="outline" loading={download.pendingKey === `${fileKind}-${index}`} disabled={Boolean(download.pendingKey)} onClick={() => void download.open(fileKind, index)}>
              {download.pendingKey !== `${fileKind}-${index}` && <Download aria-hidden="true" />}Tải tệp gốc
            </Button>
          ) : <Badge variant="neutral">Chưa lưu tệp gốc</Badge>}
          {cross?.hasReferenceFile && (
            <Button size="sm" variant="outline" loading={download.pendingKey === `${referenceKind}-${index}`} disabled={Boolean(download.pendingKey)} onClick={() => void download.open(referenceKind, index)}>
              {download.pendingKey !== `${referenceKind}-${index}` && <Download aria-hidden="true" />}Tải tệp tham chiếu
            </Button>
          )}
        </div>
      </div>
      <p>
        {part.chunkCount} đoạn tham chiếu
        {part.articleFrom !== undefined ? ` · Điều ${part.articleFrom}–${part.articleTo ?? part.articleFrom}` : ""}
        {part.fileSize ? ` · ${formatSize(part.fileSize)}` : ""}
      </p>
      <p className="text-muted-foreground">
        Tải lên {formatLegalDay(part.uploadedAt)}{part.replacedAt ? ` · Bị thay ngày ${formatLegalDay(part.replacedAt)}` : ""}
        {part.extraction ? ` · ${legalExtractionLabels[part.extraction.method]}` : ""}
        {part.extraction?.ocrPageCount ? ` (${part.extraction.ocrPageCount} trang OCR)` : ""}
      </p>
      {part.extraction?.lowConfidence && <p className="text-amber-800">Độ tin cậy nhận dạng ký tự thấp, nên đối chiếu kỹ với văn bản gốc.</p>}
      {!!part.skippedArticles?.length && <p className="text-amber-800">Điều trùng đã bỏ qua: {part.skippedArticles.join(", ")}</p>}
      {cross && (
        <div className="space-y-1">
          <Badge variant={cross.result === "same" ? "success" : "warning"}>
            {cross.result === "same" ? `Khớp tệp tham chiếu (${cross.compared} điều)` : `${cross.differing} điều khác tệp tham chiếu${cross.acknowledged ? " · đã xác nhận giữ" : ""}`}
          </Badge>
          {cross.referenceFileName && <p className="text-ui-meta text-muted-foreground">Tệp tham chiếu: {cross.referenceFileName}</p>}
          {cross.result === "different" && cross.differences.length > 0 && <p className="text-ui-meta text-muted-foreground">Các điều khác: {cross.differences.join(", ")}</p>}
        </div>
      )}
      {!!part.notes?.length && (
        <ul className="list-disc space-y-1 pl-5 text-ui-meta text-muted-foreground">
          {part.notes.map((note, noteIndex) => <li key={noteIndex}>{note}</li>)}
        </ul>
      )}
    </li>
  );
}

export function LegalSourceParts({ sourceId, parts, previousParts }: {
  sourceId: string;
  parts?: LegalSourcePartDetail[];
  previousParts?: LegalSourcePartDetail[];
}) {
  const download = useFileDownload(sourceId);
  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-ui-section font-semibold">Tài liệu đã tiếp nhận</h2>
      {!parts?.length ? <p className="mt-3 text-muted-foreground">Chưa có lịch sử tài liệu.</p> : (
        <ul className="mt-4 divide-y divide-border">
          {parts.map((part, index) => <PartItem key={`${part.uploadedAt}-${index}`} part={part} index={index} previous={false} download={download} />)}
        </ul>
      )}
      {!!previousParts?.length && (
        <details className="mt-4 rounded-lg border border-border">
          <summary className="cursor-pointer px-3 py-2 text-ui font-medium">Nội dung trước lần thay gần nhất ({previousParts.length} tệp)</summary>
          <ul className="divide-y divide-border border-t border-border px-3">
            {previousParts.map((part, index) => <PartItem key={`${part.uploadedAt}-${index}`} part={part} index={index} previous download={download} />)}
          </ul>
        </details>
      )}
    </section>
  );
}
