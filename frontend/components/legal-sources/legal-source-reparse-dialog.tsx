"use client";

import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { RefreshCcw } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { legalSourcesApi } from "@/lib/api/legal-sources";
import { useReparseLegalSourceMutation } from "@/hooks/legal-sources/use-legal-sources";
import { legalContentErrorMessage } from "@/lib/legal-sources/legal-content-errors";
import type { LegalContentPreview, LegalSource } from "@/types/legal-sources";
import { LegalContentPreviewView } from "./legal-source-content-preview";
import { LegalSourceDialogBody, LegalSourceDialogHeader, legalSourceDialogClass } from "./legal-source-dialog-layout";
import { legalSourceFieldClass as field } from "./legal-source-file-fields";
import { LegalSourceUploadActions } from "./legal-source-upload-actions";

function readCount(value: string) {
  if (!value.trim()) return undefined;
  const count = Number(value);
  if (!Number.isInteger(count) || count < 1 || count > 5000) throw new Error("Số điều dự kiến phải từ 1 đến 5000.");
  return count;
}

export function LegalSourceReparseDialog({ source, onClose }: { source: LegalSource; onClose: () => void }) {
  const mutation = useReparseLegalSourceMutation(source._id);
  const [preview, setPreview] = useState<LegalContentPreview | null>(null);
  const [count, setCount] = useState(source.coverage?.expectedArticleCount?.toString() ?? "");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const previewedCount = useRef<number | undefined>(undefined);
  const lock = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true; setPending(true); setError("");
    try {
      if (preview) {
        const result = await mutation.mutateAsync(previewedCount.current);
        toast.success(`Đã phân tích lại: sửa ${result.changes.changed}, thêm ${result.changes.added}, bỏ ${result.changes.removed} đoạn. Hệ thống đang cập nhật dữ liệu tìm kiếm.`);
        onClose();
      } else {
        const expected = readCount(count);
        const result = await legalSourcesApi.previewReparse(source._id, expected);
        previewedCount.current = expected;
        setPreview(result);
      }
    } catch (err) {
      setError(legalContentErrorMessage(err, "Không thể phân tích lại văn bản."));
    } finally { lock.current = false; setPending(false); }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent busy={pending} className={cn(legalSourceDialogClass, "sm:max-w-2xl")}>
        <LegalSourceDialogHeader
          icon={RefreshCcw}
          eyebrow={source.title}
          title="Phân tích lại văn bản"
          description="Đọc lại các tệp đã lưu bằng bộ tách điều hiện tại, không cần tải tệp lên lại. Dùng khi bộ tách điều được cải tiến hoặc khi cần đổi số điều dự kiến."
        />
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <LegalSourceDialogBody className="space-y-5">
            <label className="grid gap-2 text-ui">
              Tổng số điều dự kiến (không bắt buộc)
              <input
                type="number" min={1} max={5000} step={1} value={count} disabled={pending}
                onChange={(event) => { setCount(event.target.value); setPreview(null); setError(""); }}
                className={`${field} sm:max-w-60`}
              />
            </label>
            {preview && <LegalContentPreviewView data={preview} />}
            {error && <p role="alert" className="text-ui text-destructive">{error}</p>}
          </LegalSourceDialogBody>
          <LegalSourceUploadActions pending={pending} previewed={Boolean(preview)} saveLabel="Phân tích lại" onCancel={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
