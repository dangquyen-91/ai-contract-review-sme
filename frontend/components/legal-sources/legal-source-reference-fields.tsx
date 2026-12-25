"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { legalSourcePublishers } from "@/config/legal-source-display";
import type { LegalTextKind } from "@/types/legal-sources";
import { LegalSourceFieldGroup } from "./legal-source-dialog-layout";
import { legalSourceFieldClass as field } from "./legal-source-file-fields";

const fileInputClass = "w-full min-w-0 cursor-pointer rounded-lg border border-dashed border-input bg-muted/30 p-2 text-ui text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-2 file:text-ui file:font-medium file:text-primary";

export function LegalTextKindFields({ defaultKind = "original", defaultThrough }: { defaultKind?: LegalTextKind; defaultThrough?: string[] }) {
  const [kind, setKind] = useState<LegalTextKind>(defaultKind);
  return (
    <>
      <label className="grid gap-2 text-ui">
        Loại văn bản
        <select name="textKind" value={kind} onChange={(event) => setKind(event.target.value as LegalTextKind)} className={field}>
          <option value="original">Văn bản gốc</option>
          <option value="consolidated">Văn bản hợp nhất</option>
        </select>
      </label>
      {kind === "consolidated" && (
        <label className="grid gap-2 text-ui sm:col-span-2">
          Hợp nhất đến các văn bản *
          <textarea name="consolidatedThrough" rows={2} defaultValue={defaultThrough?.join(", ") ?? ""} placeholder="36/2009/QH12, 42/2019/QH14, 07/2022/QH15" className={cn(field, "py-2")} />
          <span className="text-ui-meta text-muted-foreground">Số hiệu các luật, nghị định sửa đổi mà bản hợp nhất đã gộp vào, theo phần đầu văn bản. Ngăn cách bằng dấu phẩy.</span>
        </label>
      )}
    </>
  );
}

export function LegalSourceReferenceFields({ required = false }: { required?: boolean }) {
  return (
    <LegalSourceFieldGroup
      title={`Tệp tham chiếu${required ? " *" : ""}`}
      description={required
        ? "Văn bản này lấy từ nguồn khác (không chính thức), nên cần gửi kèm một bản lấy từ nguồn khác để hệ thống so từng điều."
        : "Bắt buộc khi văn bản lấy từ nguồn khác (không chính thức). Hệ thống so từng điều giữa hai tệp để phát hiện chỗ sai lệch."}
    >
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
  );
}

export function LegalReferenceAcknowledgement({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-ui">
      <input type="checkbox" checked={checked} onChange={(event) => { event.stopPropagation(); onChange(event.target.checked); }} className="mt-1 size-4" />
      <span>Tôi đã xem các điều khác tệp tham chiếu và vẫn giữ nội dung của tệp chính.</span>
    </label>
  );
}
