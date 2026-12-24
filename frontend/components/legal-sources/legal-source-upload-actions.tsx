"use client";

import { Check, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LegalSourceDialogFooter } from "./legal-source-dialog-layout";

export function LegalSourceUploadActions({ pending, previewed, blocked = false, saveLabel, onCancel }: {
  pending: boolean;
  previewed: boolean;
  blocked?: boolean;
  saveLabel: string;
  onCancel: () => void;
}) {
  const ActionIcon = previewed ? Check : Eye;
  return (
    <LegalSourceDialogFooter>
      <Button variant="outline" disabled={pending} onClick={onCancel}>Hủy</Button>
      <Button type="submit" loading={pending} disabled={previewed && blocked} className="min-w-48">
        {!pending && <ActionIcon aria-hidden="true" />}
        {pending ? previewed ? "Đang lưu tài liệu…" : "Đang xem trước…" : previewed ? saveLabel : "Xem trước tài liệu"}
      </Button>
    </LegalSourceDialogFooter>
  );
}
