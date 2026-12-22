"use client";

import { toast } from "sonner";
import { FilePlus2 } from "lucide-react";
import { LegalSourceUploadActions } from "./legal-source-upload-actions";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useAppendLegalSourcePartMutation } from "@/hooks/legal-sources/use-legal-sources";
import { useLegalSourceUpload } from "@/hooks/legal-sources/use-legal-source-upload";
import { LegalSourceFileFields } from "./legal-source-file-fields";
import { LegalSourcePreview } from "./legal-source-preview";
import { LegalSourceDialogBody, LegalSourceDialogHeader, LegalSourceFieldGroup, LegalSourceFieldGroups, legalSourceDialogClass } from "./legal-source-dialog-layout";
import { LegalReferenceAcknowledgement, LegalSourceReferenceFields } from "./legal-source-reference-fields";
import type { LegalSource } from "@/types/legal-sources";

export function LegalSourceAppendDialog({ source, onClose }: { source: LegalSource; onClose: () => void }) {
  const mutation = useAppendLegalSourcePartMutation(source._id);
  const upload = useLegalSourceUpload(false, mutation.mutateAsync, () => { toast.success("Đã tiếp nhận tài liệu bổ sung. Theo dõi tiến trình trong chi tiết nguồn."); onClose(); }, {
    code: source.code, documentNumber: source.documentNumber, textKind: source.textKind, gazette: source.gazette, origin: source.origin,
  });
  const referenceRequired = source.origin?.publisher === "other";
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !upload.pending) onClose(); }}>
      <DialogContent busy={upload.pending} className={cn(legalSourceDialogClass, "sm:max-w-2xl")}>
        <LegalSourceDialogHeader
          icon={FilePlus2}
          eyebrow={source.title}
          title="Bổ sung tài liệu"
          description="Phần xem trước chỉ đánh giá tệp bổ sung; độ đầy đủ của toàn bộ nguồn được cập nhật sau khi lưu."
        />
        <form onSubmit={upload.submit} onChange={upload.reset} className="flex min-h-0 flex-1 flex-col">
          <LegalSourceDialogBody className="space-y-5">
            <fieldset disabled={upload.pending} className="min-w-0 disabled:opacity-60">
              <LegalSourceFieldGroups>
                <LegalSourceFieldGroup title="Tài liệu bổ sung">
                  <LegalSourceFileFields />
                </LegalSourceFieldGroup>
                <LegalSourceReferenceFields required={referenceRequired} />
              </LegalSourceFieldGroups>
            </fieldset>
            {upload.preview && <LegalSourcePreview data={upload.preview} />}
            {upload.preview && upload.differs && <LegalReferenceAcknowledgement checked={upload.acknowledged} onChange={upload.setAcknowledged} />}
            {upload.error && <p role="alert" className="text-ui text-destructive">{upload.error}</p>}
          </LegalSourceDialogBody>
          <LegalSourceUploadActions pending={upload.pending} previewed={Boolean(upload.preview)} saveLabel="Bổ sung vào nguồn" onCancel={onClose} />
        </form>
      </DialogContent>
    </Dialog>
  );
}
