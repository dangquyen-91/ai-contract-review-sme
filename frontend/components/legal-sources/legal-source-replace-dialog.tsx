"use client";

import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { legalSourcesApi } from "@/lib/api/legal-sources";
import { useReplaceLegalContentMutation } from "@/hooks/legal-sources/use-legal-sources";
import { isReferenceDifference, legalContentErrorMessage } from "@/lib/legal-sources/legal-content-errors";
import { assertReferenceForOrigin, legalSourceFormValues, prepareLegalUpload, readLegalOrigin } from "@/schemas/legal-source.schema";
import type { LegalContentPreview, LegalSource } from "@/types/legal-sources";
import { LegalContentPreviewView } from "./legal-source-content-preview";
import { LegalSourceDialogBody, LegalSourceDialogHeader, LegalSourceFieldGroup, LegalSourceFieldGroups, legalSourceDialogClass, legalSourceTallDialogClass } from "./legal-source-dialog-layout";
import { LegalSourceFileFields } from "./legal-source-file-fields";
import { LegalReferenceAcknowledgement, LegalSourceReferenceFields, LegalTextKindFields } from "./legal-source-reference-fields";
import { LegalSourceOriginFields } from "./legal-source-origin-fields";
import { LegalSourceUploadActions } from "./legal-source-upload-actions";

function buildReplaceBody(form: HTMLFormElement, gazette?: string) {
  const raw = new FormData(form);
  const body = prepareLegalUpload(form, false);
  body.delete("gazette");
  const origin = readLegalOrigin({
    originPublisher: String(raw.get("originPublisher") ?? ""),
    originUrl: String(raw.get("originUrl") ?? ""),
    originRetrievedAt: String(raw.get("originRetrievedAt") ?? ""),
    gazette: gazette ?? "",
  }, true);
  body.set("origin", JSON.stringify(origin));
  if (!body.has("textKind")) body.set("textKind", "original");
  assertReferenceForOrigin(body, origin);
  return body;
}

export function LegalSourceReplaceDialog({ source, onClose }: { source: LegalSource; onClose: () => void }) {
  const mutation = useReplaceLegalContentMutation(source._id);
  const defaults = legalSourceFormValues(source);
  const [preview, setPreview] = useState<LegalContentPreview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const snapshot = useRef<FormData | null>(null);
  const lock = useRef(false);
  const differs = preview?.checks.crossCheck?.result === "different";
  const anchorsFailed = preview?.checks.anchors?.result === "failed";

  function reset() { snapshot.current = null; setPreview(null); setError(""); setAcknowledged(false); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    if (snapshot.current && preview && anchorsFailed) {
      setError("Không thể thay nội dung khi tệp mới thiếu điều hoặc câu mà bộ tiêu chí rà soát đang dùng. Chọn tệp đầy đủ hơn, hoặc cập nhật bộ tiêu chí trước.");
      return;
    }
    if (snapshot.current && preview && differs && !acknowledged) {
      setError("Xem các điều khác tệp tham chiếu và đánh dấu xác nhận trước khi lưu.");
      return;
    }
    lock.current = true; setPending(true); setError("");
    try {
      if (snapshot.current && preview) {
        const body = snapshot.current;
        if (differs) body.set("acknowledgeDifferences", "true");
        const result = await mutation.mutateAsync(body);
        toast.success(`Đã thay nội dung: sửa ${result.changes.changed}, thêm ${result.changes.added}, bỏ ${result.changes.removed} đoạn. Hệ thống đang cập nhật dữ liệu tìm kiếm.`);
        onClose();
      } else {
        const body = buildReplaceBody(event.currentTarget, source.gazette);
        const result = await legalSourcesApi.previewContent(source._id, body);
        snapshot.current = body;
        setPreview(result);
      }
    } catch (err) {
      if (isReferenceDifference(err)) setAcknowledged(false);
      setError(legalContentErrorMessage(err, "Không thể xử lý tài liệu."));
    } finally { lock.current = false; setPending(false); }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent busy={pending} className={cn(legalSourceDialogClass, legalSourceTallDialogClass, "sm:max-w-3xl")}>
        <LegalSourceDialogHeader
          icon={FileUp}
          eyebrow={source.title}
          title="Thay nội dung văn bản"
          description="Dùng khi có bản mới hoặc bản chính xác hơn, ví dụ văn bản hợp nhất. Toàn bộ các phần đang lưu được thay bằng tệp này; đoạn nào không đổi được giữ nguyên để kết quả rà soát cũ vẫn mở được trích dẫn."
        />
        <form onSubmit={submit} onChange={reset} className="flex min-h-0 flex-1 flex-col">
          <LegalSourceDialogBody className="space-y-5">
            <fieldset disabled={pending} className="min-w-0 disabled:opacity-60">
              <LegalSourceFieldGroups>
                <LegalSourceFieldGroup title="Tệp văn bản mới">
                  <LegalSourceFileFields />
                  <LegalTextKindFields defaultKind={source.textKind ?? "original"} defaultThrough={source.consolidatedThrough} />
                </LegalSourceFieldGroup>
                <LegalSourceOriginFields defaults={defaults} required />
                <LegalSourceReferenceFields />
              </LegalSourceFieldGroups>
            </fieldset>
            {preview && <LegalContentPreviewView data={preview} />}
            {preview && anchorsFailed && (
              <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-ui text-amber-900">
                Không thể thay nội dung bằng tệp này: tệp thiếu điều hoặc câu mà bộ tiêu chí rà soát đang dùng (xem mục “Nội dung bộ tiêu chí cần dùng”). Chọn tệp đầy đủ hơn, hoặc cập nhật bộ tiêu chí trước.
              </p>
            )}
            {preview && differs && (
              <LegalReferenceAcknowledgement checked={acknowledged} onChange={setAcknowledged} />
            )}
            {error && <p role="alert" className="text-ui text-destructive">{error}</p>}
          </LegalSourceDialogBody>
          <LegalSourceUploadActions pending={pending} previewed={Boolean(preview)} blocked={anchorsFailed} saveLabel="Thay nội dung" onCancel={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
