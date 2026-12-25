import { Badge } from "@/components/ui/badge";
import type { LegalContentChanges, LegalContentChecks, LegalContentPreview } from "@/types/legal-sources";
import { LegalSourceCoverage } from "./legal-source-coverage";

export const legalExtractionLabels = {
  text_layer: "Lớp chữ PDF",
  ocr: "Nhận dạng ký tự (OCR)",
  mixed: "Lớp chữ PDF kết hợp OCR",
  docx: "Tệp DOCX",
  doc: "Tệp DOC",
  txt: "Tệp văn bản",
} as const;

function ChangeRefs({ label, refs }: { label: string; refs: string[] }) {
  if (!refs.length) return null;
  return <p className="text-ui-meta text-muted-foreground"><span className="font-medium text-foreground">{label}:</span> {refs.slice(0, 20).join(", ")}{refs.length > 20 ? ` và ${refs.length - 20} đoạn khác` : ""}</p>;
}

export function LegalContentChangesSummary({ changes }: { changes: LegalContentChanges }) {
  return (
    <section className="space-y-2 rounded-xl border border-border bg-card p-4 text-ui" aria-label="Thay đổi so với nội dung đang lưu">
      <h3 className="font-semibold">Thay đổi so với nội dung đang lưu</h3>
      <div className="flex flex-wrap gap-2">
        <Badge variant="neutral">Giữ nguyên: {changes.unchanged}</Badge>
        <Badge variant={changes.changed ? "warning" : "neutral"}>Sửa: {changes.changed}</Badge>
        <Badge variant={changes.added ? "info" : "neutral"}>Thêm: {changes.added}</Badge>
        <Badge variant={changes.removed ? "danger" : "neutral"}>Bỏ: {changes.removed}</Badge>
      </div>
      <ChangeRefs label="Đoạn sửa" refs={changes.changedRefs} />
      <ChangeRefs label="Đoạn thêm" refs={changes.addedRefs} />
      <ChangeRefs label="Đoạn bỏ" refs={changes.removedRefs} />
      {changes.removedCitations > 0 && (
        <p className="text-amber-800">{changes.removedCitations} trích dẫn trong các kết quả rà soát cũ đang trỏ tới đoạn sẽ bị bỏ. Kết quả cũ vẫn giữ trích dẫn đã lưu, nhưng không mở được đoạn gốc nữa.</p>
      )}
    </section>
  );
}

function CheckRow({ ok, label, detail }: { ok: boolean | null; label: string; detail?: string }) {
  return (
    <li className="flex flex-wrap items-start gap-2">
      <Badge variant={ok === null ? "neutral" : ok ? "success" : "warning"}>{ok === null ? "Không kiểm tra" : ok ? "Đạt" : "Cần xem lại"}</Badge>
      <span className="min-w-0 flex-1"><span className="font-medium">{label}</span>{detail ? ` — ${detail}` : ""}</span>
    </li>
  );
}

type AnchorFailure = NonNullable<LegalContentChecks["anchors"]>["failures"][number];

function anchorFailureText(failures: AnchorFailure[]) {
  const checksOf = (items: AnchorFailure[]) => [...new Set(items.flatMap((item) => item.checks))].join(", ");
  const missing = failures.filter((item) => item.reason === "missing_article");
  const articles = [...new Set(missing.map((item) => item.article))];
  const text = failures.filter((item) => item.reason !== "missing_article");
  const parts = [
    articles.length ? `Tệp không có ${articles.length} điều mà bộ tiêu chí trích dẫn: ${articles.map((article) => `Điều ${article} (${checksOf(missing.filter((item) => item.article === article))})`).join("; ")}.` : "",
    text.length ? `${text.length} chỗ không còn câu mà bộ tiêu chí cần: ${text.map((item) => `Điều ${item.article}${item.clause ? ` khoản ${item.clause}` : ""} (${item.checks.join(", ")})`).join("; ")}.` : "",
  ];
  return `${parts.filter(Boolean).join(" ")} Sửa bộ tiêu chí trước nếu luật thật sự đã đổi.`;
}

export function LegalContentChecksList({ checks }: { checks: LegalContentChecks }) {
  const { origin, documentNumber, anchors, crossCheck } = checks;
  return (
    <section className="space-y-2 rounded-xl border border-border bg-card p-4 text-ui" aria-label="Kiểm tra trước khi lưu">
      <h3 className="font-semibold">Kiểm tra trước khi lưu</h3>
      <ul className="space-y-2">
        {origin && <CheckRow ok={origin.ok} label="Nguồn văn bản" detail={origin.ok ? "Đã khai báo nơi lấy văn bản và đường link." : "Cần chọn nơi lấy văn bản và nhập đường link (hoặc số Công báo bản in)."} />}
        {documentNumber && (
          <CheckRow
            ok={documentNumber.result === "not_checked" ? null : documentNumber.result !== "mismatch"}
            label="Số hiệu văn bản"
            detail={documentNumber.result === "match" ? `Khớp ${documentNumber.entered}.`
              : documentNumber.result === "consolidated_number" ? `Tệp mang số ${documentNumber.detected}, là số của văn bản hợp nhất.`
              : documentNumber.result === "mismatch" ? `Tệp mang số ${documentNumber.detected}, khác số hiệu đã lưu ${documentNumber.entered}.`
              : "Không đọc được số hiệu trong tệp hoặc nguồn chưa có số hiệu."}
          />
        )}
        {anchors && (
          <CheckRow
            ok={anchors.result === "not_applicable" ? null : anchors.result === "ok"}
            label="Nội dung bộ tiêu chí cần dùng"
            detail={anchors.result === "ok" ? `Đủ ${anchors.checked} điều mà bộ tiêu chí rà soát trích dẫn.`
              : anchors.result === "failed" ? anchorFailureText(anchors.failures)
              : "Bộ tiêu chí rà soát không trích dẫn văn bản này."}
          />
        )}
        {crossCheck && (
          <CheckRow
            ok={crossCheck.sameFile ? false : crossCheck.result === "not_required" ? null : crossCheck.result === "same"}
            label="Đối chiếu tệp tham chiếu"
            detail={crossCheck.sameFile ? "Tệp tham chiếu trùng với tệp chính. Hãy chọn tệp lấy từ một nguồn khác."
              : crossCheck.result === "same" ? `Khớp ${crossCheck.compared} điều với tệp tham chiếu.`
              : crossCheck.result === "different" ? `${crossCheck.differing} điều khác tệp tham chiếu.`
              : crossCheck.result === "missing_reference" ? "Văn bản lấy từ nguồn khác (không chính thức) nên cần gửi kèm tệp tham chiếu."
              : "Không bắt buộc với nguồn chính thức."}
          />
        )}
      </ul>
      {crossCheck?.result === "different" && <LegalDifferences differences={crossCheck.differences} total={crossCheck.differing} />}
    </section>
  );
}

export function LegalDifferences({ differences, total }: { differences: NonNullable<LegalContentChecks["crossCheck"]>["differences"]; total: number }) {
  if (!differences.length) return null;
  return (
    <details className="rounded-lg border border-border">
      <summary className="cursor-pointer px-3 py-2 font-medium">Xem các điều khác nhau ({total > differences.length ? `${differences.length} đầu tiên trong ${total}` : total})</summary>
      <ul className="max-h-72 space-y-2 overflow-y-auto border-t border-border p-3">
        {differences.map((item, index) => (
          <li key={`${item.article}-${index}`} className="space-y-1 text-ui-meta">
            <p className="font-semibold">{item.article}{item.kind === "missing_in_reference" ? " · không có trong tệp tham chiếu" : item.similarity !== undefined ? ` · giống ${Math.round(item.similarity)}%` : ""}</p>
            {item.main && <p className="whitespace-pre-line break-words"><span className="text-muted-foreground">Tệp chính:</span> {item.main}</p>}
            {item.reference && <p className="whitespace-pre-line break-words"><span className="text-muted-foreground">Tệp tham chiếu:</span> {item.reference}</p>}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function LegalContentPreviewView({ data }: { data: LegalContentPreview }) {
  return (
    <div className="space-y-4" aria-label="Kết quả xem trước">
      <LegalContentChangesSummary changes={data.changes} />
      <LegalContentChecksList checks={data.checks} />
      <LegalSourceCoverage coverage={data.coverage} />
      {data.documentNumber && <p className="text-ui">Số hiệu nhận diện trong tệp: <strong>{data.documentNumber}</strong></p>}
      {data.parts.map((part, index) => part.extraction && (
        <p key={index} className="text-ui-meta text-muted-foreground">
          {part.fileName ?? `Phần ${index + 1}`}: {legalExtractionLabels[part.extraction.method]}
          {part.extraction.ocrPageCount ? ` · ${part.extraction.ocrPageCount} trang OCR` : ""}
          {part.extraction.lowConfidence ? " · độ tin cậy OCR thấp, nên kiểm tra kỹ" : ""}
        </p>
      ))}
      <p className="text-ui-meta text-muted-foreground">Đây là bản xem trước, nội dung chưa thay đổi.</p>
    </div>
  );
}
