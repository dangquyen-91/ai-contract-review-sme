"use client";

import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { legalSourceStatuses, legalSourceTypes } from "@/config/legal-source-display";
import { useLegalSourceEdit } from "@/hooks/legal-sources/use-legal-source-edit";
import { legalSourceFormValues } from "@/schemas/legal-source.schema";
import type { LegalSource } from "@/types/legal-sources";
import { legalSourceFieldClass as field } from "./legal-source-file-fields";
import { LegalSourceOriginFields } from "./legal-source-origin-fields";
import { LegalSourceContractTypesField } from "./legal-source-contract-types-field";
import {
  LegalSourceDialogBody,
  LegalSourceDialogFooter,
  LegalSourceDialogHeader,
  LegalSourceFieldGroup,
  LegalSourceFieldGroups,
  legalSourceDialogClass,
  legalSourceTallDialogClass,
} from "./legal-source-dialog-layout";

type FormValues = ReturnType<typeof legalSourceFormValues>;

function EditDetailsFields({ values }: { values: FormValues }) {
  return (
    <LegalSourceFieldGroup title="Thông tin văn bản">
      <label className="grid gap-2 text-ui sm:col-span-2">Tên nguồn *<input name="title" required minLength={2} maxLength={300} defaultValue={values.title} className={field} /></label>
      <label className="grid content-start gap-2 text-ui">
        Tên viết tắt khi trích dẫn *
        <input name="citationLabel" required maxLength={100} defaultValue={values.citationLabel} placeholder="BLDS 2015" className={field} />
        <span className="text-ui-meta text-muted-foreground">Hiện trong trích dẫn, ví dụ “BLDS 2015, Điều 385”.</span>
      </label>
      <label className="grid gap-2 text-ui">Loại nguồn<select name="sourceType" defaultValue={values.sourceType} className={field}>{Object.entries(legalSourceTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="grid gap-2 text-ui">Số hiệu văn bản<input name="documentNumber" maxLength={60} defaultValue={values.documentNumber} className={field} /></label>
      <label className="grid gap-2 text-ui">Cơ quan ban hành<input name="issuingBody" maxLength={200} defaultValue={values.issuingBody} className={field} /></label>
      <label className="grid gap-2 text-ui sm:col-span-2">
        Tổng số điều dự kiến
        <input name="expectedArticleCount" type="number" min={1} max={5000} step={1} defaultValue={values.expectedArticleCount} className={`${field} sm:max-w-60`} />
        <span className="text-ui-meta text-muted-foreground">Dùng để đối chiếu độ đầy đủ; hệ thống tính lại sau khi lưu.</span>
      </label>
    </LegalSourceFieldGroup>
  );
}

function EditValidityFields({ values }: { values: FormValues }) {
  return (
    <LegalSourceFieldGroup title="Hiệu lực & thời gian">
      <label className="grid gap-2 text-ui sm:col-span-2">
        Hiệu lực văn bản
        <select name="status" defaultValue={values.status} className={`${field} sm:max-w-[calc(50%-0.5rem)]`}>{Object.entries(legalSourceStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <span className="text-ui-meta text-muted-foreground">Văn bản đã bãi bỏ không còn được tra cứu khi rà soát và hỏi đáp.</span>
      </label>
      <label className="grid gap-2 text-ui">Ngày ban hành<input name="issuedDate" type="date" defaultValue={values.issuedDate} className={field} /></label>
      <label className="grid gap-2 text-ui">Ngày hiệu lực<input name="effectiveDate" type="date" defaultValue={values.effectiveDate} className={field} /></label>
      <label className="grid gap-2 text-ui">Ngày hết hiệu lực<input name="expiryDate" type="date" defaultValue={values.expiryDate} className={field} /></label>
    </LegalSourceFieldGroup>
  );
}

export function LegalSourceEditDialog({ source, onClose }: { source: LegalSource; onClose: () => void }) {
  const edit = useLegalSourceEdit(source, onClose);
  const values = legalSourceFormValues(source);
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !edit.pending) onClose(); }}>
      <DialogContent busy={edit.pending} className={cn(legalSourceDialogClass, legalSourceTallDialogClass, "sm:max-w-3xl")}>
        <LegalSourceDialogHeader
          icon={Pencil}
          eyebrow={`Mã nguồn ${source.code || "—"} · không thay đổi được`}
          title="Sửa thông tin nguồn"
          description={<>{source.title}. Để trống ô không bắt buộc để xóa thông tin đó.</>}
        />
        <form onSubmit={edit.submit} onChange={edit.clearError} className="flex min-h-0 flex-1 flex-col">
          <LegalSourceDialogBody className="space-y-5">
            <fieldset disabled={edit.pending} className="min-w-0 disabled:opacity-60">
              <LegalSourceFieldGroups>
                <EditDetailsFields values={values} />
                <LegalSourceContractTypesField sourceCode={source.code} defaultValues={source.contractTypes} />
                <EditValidityFields values={values} />
                <LegalSourceOriginFields defaults={values} required={Boolean(source.origin?.publisher)} />
              </LegalSourceFieldGroups>
            </fieldset>
            {edit.error && <p role="alert" className="text-ui text-destructive">{edit.error}</p>}
          </LegalSourceDialogBody>
          <LegalSourceDialogFooter>
            <Button variant="outline" disabled={edit.pending} onClick={onClose}>Hủy</Button>
            <Button type="submit" loading={edit.pending} className="min-w-40">Lưu thay đổi</Button>
          </LegalSourceDialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
