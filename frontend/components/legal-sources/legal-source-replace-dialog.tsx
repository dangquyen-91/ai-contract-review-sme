"use client";

import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { legalSourcesApi } from "@/lib/api/legal-sources";
import { legalSourcePublishers } from "@/config/legal-source-display";
import { useReplaceLegalContentMutation } from "@/hooks/legal-sources/use-legal-sources";
import { isReferenceDifference, legalContentErrorMessage } from "@/lib/legal-sources/legal-content-errors";
import { legalSourceFormValues, prepareLegalUpload, readLegalOrigin } from "@/schemas/legal-source.schema";
import type { LegalContentPreview, LegalSource } from "@/types/legal-sources";
import { LegalContentPreviewView } from "./legal-source-content-preview";
import { LegalSourceDialogBody, LegalSourceDialogHeader, LegalSourceFieldGroup, LegalSourceFieldGroups, legalSourceDialogClass, legalSourceTallDialogClass } from "./legal-source-dialog-layout";
import { LegalSourceFileFields, legalSourceFieldClass as field } from "./legal-source-file-fields";
import { LegalSourceOriginFields } from "./legal-source-origin-fields";
import { LegalSourceUploadActions } from "./legal-source-upload-actions";

const fileInputClass = "w-full min-w-0 cursor-pointer rounded-lg border border-dashed border-input bg-muted/30 p-2 text-ui text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-2 file:text-ui file:font-medium file:text-primary";

function buildReplaceBody(form: HTMLFormElement, gazette?: string) {
  const raw = new FormData(form);
  const reference = raw.get("referenceFile");
  const hasReference = reference instanceof File && reference.size > 0;
  const body = prepareLegalUpload(form, false);
  const request = new FormData();
  request.set("file", body.get("file")!);
  if (body.has("expectedArticleCount")) request.set("expectedArticleCount", body.get("expectedArticleCount")!);
  const origin = readLegalOrigin({
    originPublisher: String(raw.get("originPublisher") ?? ""),
    originUrl: String(raw.get("originUrl") ?? ""),
    originRetrievedAt: String(raw.get("originRetrievedAt") ?? ""),
    gazette: gazette ?? "",
  }, true);
  request.set("origin", JSON.stringify(origin));
  const textKind = String(raw.get("textKind") ?? "original");
  request.set("textKind", textKind);
  const through = String(raw.get("consolidatedThrough") ?? "").split(/[\n,;]/).map((item) => item.trim()).filter(Boolean);
  if (textKind === "consolidated") {
    if (!through.length) throw new Error("Văn bản hợp nhất cần ghi các văn bản sửa đổi đã được hợp nhất.");
    if (new Set(through).size !== through.length) throw new Error("Danh sách văn bản sửa đổi có số hiệu bị lặp.");
    if (through.some((item) => item.length > 60)) throw new Error("Mỗi số hiệu văn bản sửa đổi tối đa 60 ký tự.");
    request.set("consolidatedThrough", JSON.stringify(through));
  }
  if (hasReference) {
    if (reference.size > 20 * 1024 * 1024) throw new Error("Tệp tham chiếu không được vượt quá 20 MB.");
    request.set("referenceFile", reference);
    const referenceOrigin = readLegalOrigin({
      originPublisher: String(raw.get("referencePublisher") ?? ""),
      originUrl: String(raw.get("referenceUrl") ?? ""),
      originRetrievedAt: String(raw.get("referenceRetrievedAt") ?? ""),
    }, true);
    request.set("referenceOrigin", JSON.stringify(referenceOrigin));
  } else if (origin?.publisher === "other") {
    throw new Error("Văn bản lấy từ nguồn khác (không chính thức) cần gửi kèm tệp tham chiếu lấy từ một nguồn khác để đối chiếu.");
  }
  return request;
}

export function LegalSourceReplaceDialog({ source, onClose }: { source: LegalSource; onClose: () => void }) {
  const mutation = useReplaceLegalContentMutation(source._id);
  const defaults = legalSourceFormValues(source);
  const [preview, setPreview] = useState<LegalContentPreview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const [textKind, setTextKind] = useState(source.textKind ?? "original");
  const snapshot = useRef<FormData | null>(null);
  const lock = useRef(false);
  const differs = preview?.checks.crossCheck?.result === "different";

  function reset() { snapshot.current = null; setPreview(null); setError(""); setAcknowledged(false); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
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
                  <label className="grid gap-2 text-ui">
                    Loại văn bản
                    <select name="textKind" value={textKind} onChange={(event) => setTextKind(event.target.value as typeof textKind)} className={field}>
                      <option value="original">Văn bản gốc</option>
                      <option value="consolidated">Văn bản hợp nhất</option>
                    </select>
                  </label>
                  {textKind === "consolidated" && (
                    <label className="grid gap-2 text-ui sm:col-span-2">
                      Hợp nhất đến các văn bản *
                      <textarea name="consolidatedThrough" rows={2} defaultValue={source.consolidatedThrough?.join(", ") ?? ""} placeholder="36/2009/QH12, 42/2019/QH14, 07/2022/QH15" className={cn(field, "py-2")} />
                      <span className="text-ui-meta text-muted-foreground">Số hiệu các luật, nghị định sửa đổi mà bản hợp nhất đã gộp vào, theo phần đầu văn bản. Ngăn cách bằng dấu phẩy.</span>
                    </label>
                  )}
                </LegalSourceFieldGroup>
                <LegalSourceOriginFields defaults={defaults} required />
                <LegalSourceFieldGroup title="Tệp tham chiếu" description="Bắt buộc khi văn bản lấy từ nguồn khác (không chính thức). Hệ thống so từng điều giữa hai tệp để phát hiện chỗ sai lệch.">
                  <label className="grid gap-2 text-ui sm:col-span-2">
                    Tệp tham chiếu
                    <input name="referenceFile" type="file" accept=".pdf,.docx,.txt" className={fileInputClass} />
                  </label>
                  <label className="grid gap-2 text-ui">
                    Nơi lấy tệp tham chiếu
                    <select name="referencePublisher" defaultValue="" className={field}>
                      <option value="">Chọn nơi lấy văn bản</option>
                      {Object.entries(legalSourcePublishers).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-2 text-ui">
                    Ngày truy cập
                    <input name="referenceRetrievedAt" type="date" className={field} />
                  </label>
                  <label className="grid gap-2 text-ui sm:col-span-2">
                    Đường link tệp tham chiếu
                    <input name="referenceUrl" type="url" inputMode="url" maxLength={500} placeholder="https://..." className={field} />
                  </label>
                </LegalSourceFieldGroup>
              </LegalSourceFieldGroups>
            </fieldset>
            {preview && <LegalContentPreviewView data={preview} />}
            {preview && differs && (
              <label className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-ui">
                <input type="checkbox" checked={acknowledged} onChange={(event) => { event.stopPropagation(); setAcknowledged(event.target.checked); }} className="mt-1 size-4" />
                <span>Tôi đã xem các điều khác tệp tham chiếu và vẫn giữ nội dung của tệp chính.</span>
              </label>
            )}
            {error && <p role="alert" className="text-ui text-destructive">{error}</p>}
          </LegalSourceDialogBody>
          <LegalSourceUploadActions pending={pending} previewed={Boolean(preview)} saveLabel="Thay nội dung" onCancel={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
