"use client";

import { useRef } from "react";
import { Trash2 } from "lucide-react";
import type { LegalSource } from "@/types/legal-sources";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { LegalSourceDialogBody, LegalSourceDialogFooter, LegalSourceDialogHeader, legalSourceDialogClass } from "./legal-source-dialog-layout";

export function LegalSourceDeleteConfirmation({ source, pending, error, onConfirm, onCancel }: {
  source: LegalSource; pending: boolean; error: string; onConfirm: () => void; onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onCancel(); }}>
      <DialogContent busy={pending} className={cn(legalSourceDialogClass, "sm:max-w-lg")} onOpenAutoFocus={(event) => { event.preventDefault(); cancelRef.current?.focus(); }}>
        <LegalSourceDialogHeader
          icon={Trash2}
          tone="danger"
          divider={Boolean(error)}
          title="Xóa nguồn pháp lý?"
          description={<>Nguồn “{source.title}” và các đoạn tham chiếu sẽ bị xóa khỏi kho. Không thể hoàn tác thao tác này.</>}
        />
        {error && (
          <LegalSourceDialogBody>
            <p role="alert" className="text-ui text-destructive">{error}</p>
          </LegalSourceDialogBody>
        )}
        <LegalSourceDialogFooter>
          <Button ref={cancelRef} variant="outline" disabled={pending} onClick={onCancel}>Hủy</Button>
          <Button variant="destructive" loading={pending} onClick={onConfirm} className="min-w-36">{!pending && <Trash2 aria-hidden="true" />}{pending ? "Đang xóa…" : "Xóa nguồn"}</Button>
        </LegalSourceDialogFooter>
      </DialogContent>
    </Dialog>
  );
}
