"use client";

import { useRef } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { useLegalSourceUsage } from "@/hooks/legal-sources/use-legal-sources";
import type { LegalSource } from "@/types/legal-sources";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { LegalSourceDialogBody, LegalSourceDialogFooter, LegalSourceDialogHeader, legalSourceDialogClass } from "./legal-source-dialog-layout";
import { usageImpactText } from "./legal-source-usage";

export function LegalSourceDeleteConfirmation({ source, pending, error, onConfirm, onCancel }: {
  source: LegalSource; pending: boolean; error: string; onConfirm: () => void; onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const usage = useLegalSourceUsage(source._id).data;
  const impact = usageImpactText(usage);
  const cited = (usage?.reviews.findings ?? 0) + (usage?.chats.answers ?? 0);
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onCancel(); }}>
      <DialogContent busy={pending} className={cn(legalSourceDialogClass, "sm:max-w-lg")} onOpenAutoFocus={(event) => { event.preventDefault(); cancelRef.current?.focus(); }}>
        <LegalSourceDialogHeader
          icon={Trash2}
          tone="danger"
          divider={Boolean(error || impact || cited)}
          title="Xóa nguồn pháp lý?"
          description={<>Nguồn “{source.title}” và các đoạn tham chiếu sẽ bị xóa khỏi kho. Không thể hoàn tác thao tác này.</>}
        />
        {(error || impact || cited > 0) && (
          <LegalSourceDialogBody className="space-y-3">
            {impact && (
              <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-ui text-amber-900">
                <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {impact}
              </p>
            )}
            {cited > 0 && (
              <p className="text-ui text-muted-foreground">
                AI đã trích dẫn văn bản này trong {usage?.reviews.findings ?? 0} vấn đề rà soát và {usage?.chats.answers ?? 0} câu trả lời chat. Các kết quả đó không bị chấm lại.
              </p>
            )}
            {error && <p role="alert" className="text-ui text-destructive">{error}</p>}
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
