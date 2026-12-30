"use client";
import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { emptyCheck, issuesUnder } from "@/lib/criteria-sets/editor";
import type { CriteriaSetCheck, CriteriaSetField, CriteriaSetIssue, CriteriaSetMeta } from "@/types/criteria-sets";
import { CheckEditor } from "./check-editor";
import { EditorCard } from "./editor-controls";

export function ChecksEditor({
  checks,
  onChange,
  fields,
  meta,
  contractType,
  unitClauseTypes,
  publishedCodes,
  issues,
}: {
  checks: CriteriaSetCheck[];
  onChange: (checks: CriteriaSetCheck[]) => void;
  fields: CriteriaSetField[];
  meta: CriteriaSetMeta;
  contractType?: string;
  unitClauseTypes: string[];
  publishedCodes: Set<string>;
  issues: CriteriaSetIssue[];
}) {
  const [query, setQuery] = useState("");
  const confirm = useConfirm();
  const needle = query.trim().toLocaleLowerCase("vi");
  const visible = checks
    .map((check, index) => ({ check, index }))
    .filter(({ check }) => !needle || `${check.code} ${check.title}`.toLocaleLowerCase("vi").includes(needle));
  return (
    <EditorCard
      title={`Tiêu chí (${checks.length})`}
      description="Mỗi tiêu chí chọn một loại phép kiểm có sẵn và chấm trên các trường trích xuất. Tiêu chí đã áp dụng không xoá hay đổi mã được."
      actions={
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setQuery("");
            onChange([...checks, emptyCheck(contractType ? [contractType] : [], fields)]);
          }}
        >
          <Plus size={14} /> Thêm tiêu chí
        </Button>
      }
    >
      {checks.length > 6 && (
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
          <Search size={16} className="text-slate-400" />
          <input
            aria-label="Tìm tiêu chí"
            className="w-full bg-transparent py-2 text-sm outline-none"
            placeholder="Tìm theo mã hoặc tiêu đề…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      )}
      <div className="space-y-2">
        {visible.map(({ check, index }) => (
          <CheckEditor
            key={index}
            check={check}
            fields={fields}
            meta={meta}
            contractType={contractType}
            unitClauseTypes={unitClauseTypes}
            published={publishedCodes.has(check.code)}
            issues={issuesUnder(issues, `checks.${index}`)}
            onChange={(next) => onChange(checks.map((item, i) => (i === index ? next : item)))}
            onRemove={async () => {
              if (await confirm({ title: `Xoá tiêu chí ${check.code || "mới"}?`, description: "Tiêu chí bị bỏ khỏi bản nháp; thay đổi chỉ được ghi khi bạn bấm Lưu bản nháp.", confirmLabel: "Xoá", destructive: true }))
                onChange(checks.filter((_, i) => i !== index));
            }}
          />
        ))}
        {!visible.length && <p className="py-6 text-center text-sm text-slate-500">Không có tiêu chí phù hợp.</p>}
      </div>
    </EditorCard>
  );
}
