"use client";

import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useLegalSourceDetail } from "@/hooks/legal-sources/use-legal-source-detail";
import { LegalSourceDetailContent } from "./legal-source-detail-content";
import { LegalSourceDialogBody, LegalSourceDialogFooter, LegalSourceDialogHeader, legalSourceDialogClass } from "./legal-source-dialog-layout";

export function LegalSourceDetailDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const workflow = useLegalSourceDetail(id, onClose);
  const blocked = workflow.busy || workflow.append || workflow.editing || workflow.deleting;
  function close() { if (!blocked) onClose(); }
  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent busy={blocked} className={cn(legalSourceDialogClass, "h-[calc(100dvh-2rem)] sm:max-w-4xl")}>
        <LegalSourceDialogHeader
          icon={FileText}
          eyebrow="Chi tiết nguồn pháp lý"
          title={workflow.source?.title || "Thông tin nguồn pháp lý"}
          description="Thông tin văn bản, độ đầy đủ tài liệu và tiến trình xử lý."
        />
        <LegalSourceDialogBody className="sm:py-6">
          <LegalSourceDetailContent workflow={workflow} />
        </LegalSourceDialogBody>
        <LegalSourceDialogFooter>
          <Button variant="outline" className="w-full sm:w-auto" disabled={blocked} onClick={close}>Đóng chi tiết</Button>
        </LegalSourceDialogFooter>
      </DialogContent>
    </Dialog>
  );
}
