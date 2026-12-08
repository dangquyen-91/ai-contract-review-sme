"use client";

import { useState } from "react";
import { FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCreateLegalSourceMutation } from "@/hooks/legal-sources/use-legal-sources";
import { useLegalSourceUpload } from "@/hooks/legal-sources/use-legal-source-upload";
import { LegalSourceForm } from "./legal-source-form";
import { LegalSourceDialogBody, LegalSourceDialogHeader, legalSourceDialogClass, legalSourceTallDialogClass } from "./legal-source-dialog-layout";
import type { LegalSource } from "@/types/legal-sources";

const steps = ["Thông tin & tải tệp", "Xem trước & xác nhận"];

function CreateSteps({ current }: { current: number }) {
  return (
    <ol aria-label="Các bước thêm nguồn" className="flex flex-wrap gap-2 text-ui-meta">
      {steps.map((label, index) => (
        <li
          key={label}
          aria-current={current === index ? "step" : undefined}
          className={cn(
            "rounded-full border px-3 py-1",
            current === index ? "border-primary/30 bg-accent font-semibold text-primary" : "border-border text-muted-foreground",
          )}
        >
          {index + 1}. {label}
        </li>
      ))}
    </ol>
  );
}

function DiscardNotice({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <LegalSourceDialogBody>
      <div role="alert" className="rounded-xl border border-border bg-muted p-4">
        <p className="text-ui font-medium">Bỏ thông tin đang nhập?</p>
        <p className="mt-1 text-ui-meta text-muted-foreground">Thông tin và tệp đã chọn sẽ không được lưu.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <Button size="sm" variant="outline" onClick={onKeep} ref={(node) => { node?.focus(); }}>Tiếp tục nhập</Button>
          <Button size="sm" variant="destructive" onClick={onDiscard}>Bỏ thay đổi</Button>
        </div>
      </div>
    </LegalSourceDialogBody>
  );
}

export function LegalSourceCreateDialog({ initialCode, onSaved, onClose }: { initialCode?: string; onSaved: (source: LegalSource) => void; onClose: () => void }) {
  const mutation = useCreateLegalSourceMutation();
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState(false);
  const upload = useLegalSourceUpload(true, mutation.mutateAsync, onSaved);
  function requestClose() {
    if (upload.pending) return;
    if (dirty) setDiscard(true);
    else onClose();
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
      <DialogContent busy={upload.pending} className={cn(legalSourceDialogClass, legalSourceTallDialogClass, "sm:max-w-3xl")}>
        <LegalSourceDialogHeader
          icon={FilePlus2}
          title="Thêm nguồn pháp lý"
          description="Nhập thông tin và kiểm tra tài liệu trước khi thêm vào kho."
        >
          <CreateSteps current={upload.preview ? 1 : 0} />
        </LegalSourceDialogHeader>
        {discard && <DiscardNotice onKeep={() => setDiscard(false)} onDiscard={onClose} />}
        {/* Kept mounted while the discard notice shows so the typed values and chosen file survive. */}
        <div hidden={discard} className={discard ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
          <LegalSourceForm upload={upload} defaultCode={initialCode} onCancel={requestClose} onChange={() => setDirty(true)} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
