"use client";

import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { LegalSourceUploadActions } from "./legal-source-upload-actions";
import { legalSourceStatuses, legalSourceTypes } from "@/config/legal-source-display";
import type { useLegalSourceUpload } from "@/hooks/legal-sources/use-legal-source-upload";
import { LegalSourcePreview } from "./legal-source-preview";
import { LegalSourceFileFields, legalSourceFieldClass as field } from "./legal-source-file-fields";
import { LegalSourceCodeField } from "./legal-source-code-field";
import { LegalSourceContractTypesField } from "./legal-source-contract-types-field";
import { LegalSourceOriginFields } from "./legal-source-origin-fields";
import { LegalReferenceAcknowledgement, LegalSourceReferenceFields, LegalTextKindFields } from "./legal-source-reference-fields";
import { LegalSourceDialogBody, LegalSourceDialogFooter, LegalSourceFieldGroup, LegalSourceFieldGroups } from "./legal-source-dialog-layout";

function LegalSourceDetailsFields({ defaultCode }: { defaultCode?: string }) {
  const [code, setCode] = useState(defaultCode ?? "");
  return (
    <>
      <LegalSourceFieldGroup title="Thông tin văn bản">
        <label className="grid gap-2 text-ui sm:col-span-2">Tên nguồn *<input name="title" required minLength={2} maxLength={300} placeholder="Bộ luật Dân sự 2015" className={field} /></label>
        <LegalSourceCodeField code={code} onCodeChange={setCode} />
        <label className="grid content-start gap-2 text-ui">
          Tên viết tắt khi trích dẫn *
          <input name="citationLabel" required maxLength={100} placeholder="BLDS 2015" className={field} />
          <span className="text-ui-meta text-muted-foreground">Hiện trong trích dẫn, ví dụ “BLDS 2015, Điều 385”.</span>
        </label>
        <label className="grid gap-2 text-ui">Loại nguồn<select name="sourceType" className={field}>{Object.entries(legalSourceTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="grid gap-2 text-ui">Hiệu lực văn bản<select name="status" className={field}>{Object.entries(legalSourceStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="grid gap-2 text-ui">Số hiệu văn bản<input name="documentNumber" maxLength={60} placeholder="91/2015/QH13" className={field} /></label>
        <label className="grid gap-2 text-ui">Cơ quan ban hành<input name="issuingBody" maxLength={200} className={field} /></label>
      </LegalSourceFieldGroup>
      <LegalSourceContractTypesField sourceCode={code} />
      <LegalSourceFieldGroup title="Thời gian hiệu lực">
        <label className="grid gap-2 text-ui">Ngày ban hành<input name="issuedDate" type="date" className={field} /></label>
        <label className="grid gap-2 text-ui">Ngày hiệu lực<input name="effectiveDate" type="date" className={field} /></label>
        <label className="grid gap-2 text-ui">Ngày hết hiệu lực<input name="expiryDate" type="date" className={field} /></label>
      </LegalSourceFieldGroup>
      <LegalSourceOriginFields required />
      <LegalSourceFieldGroup title="Tài liệu" description="Hệ thống đọc tệp và cho xem trước các điều luật trước khi thêm vào kho.">
        <LegalSourceFileFields />
        <LegalTextKindFields />
      </LegalSourceFieldGroup>
      <LegalSourceReferenceFields />
    </>
  );
}

export function LegalSourceForm({ upload, defaultCode, onCancel, onChange }: {
  upload: ReturnType<typeof useLegalSourceUpload>; defaultCode?: string; onCancel: () => void; onChange: () => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLHeadingElement>(null);
  const previewed = Boolean(upload.preview);
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
    if (previewed) previewRef.current?.focus();
  }, [previewed]);
  return (
    <form onSubmit={upload.submit} onChange={() => { upload.reset(); onChange(); }} aria-busy={upload.pending} className="flex min-h-0 flex-1 flex-col text-card-foreground">
      <LegalSourceDialogBody ref={contentRef} className="space-y-5">
        <div hidden={previewed}>
          <fieldset disabled={upload.pending} className="min-w-0 disabled:opacity-60">
            <LegalSourceFieldGroups>
              <LegalSourceDetailsFields defaultCode={defaultCode} />
            </LegalSourceFieldGroups>
          </fieldset>
        </div>
        {upload.preview && (
          <section aria-label="Xem trước và xác nhận">
            <h2 ref={previewRef} tabIndex={-1} className="mb-4 text-ui-section font-semibold outline-none">Kiểm tra tài liệu trước khi lưu</h2>
            <LegalSourcePreview data={upload.preview} />
            {upload.differs && <div className="mt-4"><LegalReferenceAcknowledgement checked={upload.acknowledged} onChange={upload.setAcknowledged} /></div>}
          </section>
        )}
        {upload.error && <p role="alert" className="text-ui text-destructive">{upload.error}</p>}
      </LegalSourceDialogBody>
      {upload.preview ? (
        <LegalSourceDialogFooter>
          <Button variant="outline" disabled={upload.pending} onClick={upload.reset}><ArrowLeft aria-hidden="true" />Quay lại</Button>
          <Button type="submit" loading={upload.pending} className="min-w-48">Thêm vào kho</Button>
        </LegalSourceDialogFooter>
      ) : (
        <LegalSourceUploadActions pending={upload.pending} previewed={false} saveLabel="Thêm vào kho" onCancel={onCancel} />
      )}
    </form>
  );
}
