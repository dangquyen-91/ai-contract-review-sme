"use client";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { emptyField, issuesUnder, withOptional } from "@/lib/criteria-sets/editor";
import type { Aspect, EvidenceStandard, FieldKind, CriteriaSetCheck, CriteriaSetField, CriteriaSetIssue, CriteriaSetMeta } from "@/types/criteria-sets";
import { EditorCard, FormRow, IssueList, SelectInput, TextArea, TextInput } from "./editor-controls";

function usedBy(checks: CriteriaSetCheck[], key: string) {
  return checks
    .filter((check) => {
      const test = check.test;
      if ("field" in test && test.field === key) return true;
      if (test.kind === "all_stated") return test.fields.includes(key);
      if (test.kind === "fails_when_all") return test.conditions.some((condition) => condition.field === key);
      return false;
    })
    .map((check) => check.code || "(chưa có mã)");
}

export function FieldsEditor({
  fields,
  checks,
  onChange,
  issues,
  meta,
}: {
  fields: CriteriaSetField[];
  checks: CriteriaSetCheck[];
  onChange: (fields: CriteriaSetField[]) => void;
  issues: CriteriaSetIssue[];
  meta: CriteriaSetMeta;
}) {
  const confirm = useConfirm();
  const update = (index: number, patch: Partial<CriteriaSetField>) =>
    onChange(fields.map((field, i) => (i === index ? { ...field, ...patch } : field)));
  return (
    <EditorCard
      title={`Trường trích xuất (${fields.length})`}
      description="Thông tin AI đọc từ hợp đồng, kèm câu trích nguyên văn. Tiêu chí chấm trên các trường này."
      actions={
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...fields, emptyField()])}>
          <Plus size={14} /> Thêm trường
        </Button>
      }
    >
      <div className="space-y-3">
        {fields.map((field, index) => {
          const users = usedBy(checks, field.key);
          return (
            <article key={index} className="space-y-3 rounded-xl border border-slate-200 p-4">
              <div className="grid gap-3 md:grid-cols-[1fr_1.5fr_1fr_1fr_auto]">
                <FormRow label="Mã" required>
                  <TextInput value={field.key} placeholder="vd. probation_days" onChange={(key) => update(index, { key })} />
                </FormRow>
                <FormRow label="Tên hiển thị" required>
                  <TextInput value={field.label} onChange={(label) => update(index, { label })} />
                </FormRow>
                <FormRow label="Khía cạnh">
                  <SelectInput<Aspect>
                    value={field.aspect}
                    options={meta.aspects.map((aspect) => ({ value: aspect.code, label: aspect.label }))}
                    onChange={(aspect) => update(index, { aspect })}
                  />
                </FormRow>
                <FormRow label="Kiểu dữ liệu">
                  <SelectInput<FieldKind>
                    value={field.kind}
                    options={meta.fieldKinds.map((kind) => ({ value: kind.code, label: kind.label }))}
                    onChange={(kind) => update(index, { kind })}
                  />
                </FormRow>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="self-end"
                  aria-label={`Xoá trường ${field.key}`}
                  onClick={async () => {
                    if (
                      users.length &&
                      !(await confirm({
                        title: `Xoá trường ${field.key || "mới"}?`,
                        description: `Trường này đang được dùng bởi ${users.join(", ")}. Các tiêu chí đó sẽ báo lỗi cho tới khi bạn sửa lại.`,
                        confirmLabel: "Vẫn xoá",
                        destructive: true,
                      }))
                    )
                      return;
                    onChange(fields.filter((_, i) => i !== index));
                  }}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
              <FormRow
                label="Mức chứng minh"
                hint={meta.evidenceStandards.find((item) => item.code === (field.evidenceStandard ?? "standard"))?.description}
              >
                <SelectInput<EvidenceStandard>
                  value={field.evidenceStandard ?? "standard"}
                  options={meta.evidenceStandards.map((item) => ({ value: item.code, label: item.label }))}
                  onChange={(standard) =>
                    onChange(
                      fields.map((item, i) =>
                        i === index ? withOptional(item, "evidenceStandard", standard === "strict" ? "strict" : undefined) : item,
                      ),
                    )
                  }
                />
              </FormRow>
              <FormRow label="Câu lệnh cho AI" required hint="Sửa câu lệnh thì phải chạy thử trước khi áp dụng.">
                <TextArea value={field.extraction} onChange={(extraction) => update(index, { extraction })} />
              </FormRow>
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <label className="flex items-center gap-2 text-slate-600">
                  <Checkbox
                    checked={Boolean(field.deferrable)}
                    onCheckedChange={(checked) =>
                      onChange(
                        fields.map((item, i) => (i === index ? withOptional(item, "deferrable", checked === true ? true : undefined) : item)),
                      )
                    }
                  />
                  Hợp đồng có thể dẫn chiếu giá trị này sang văn bản khác
                </label>
                <span className="text-xs text-slate-500">{users.length ? `Dùng bởi ${users.join(", ")}` : "Chưa tiêu chí nào dùng"}</span>
              </div>
              <IssueList issues={issuesUnder(issues, String(index))} />
            </article>
          );
        })}
      </div>
    </EditorCard>
  );
}
