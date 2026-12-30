"use client";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { emptyRequiredContent, issuesUnder, withOptional } from "@/lib/criteria-sets/editor";
import type { CriteriaSetIssue, CriteriaSetMeta, RequiredContentItem } from "@/types/criteria-sets";
import { ArticleRefEditor } from "./article-ref-editor";
import { EditorCard, FormRow, IssueList, SelectInput, TextInput } from "./editor-controls";

const parseCodes = (value: string) =>
  value
    .split(/[,\s]+/)
    .map((code) => code.trim())
    .filter(Boolean);

export function RequiredContentEditor({
  items,
  onChange,
  meta,
  issues,
}: {
  items: RequiredContentItem[];
  onChange: (items: RequiredContentItem[]) => void;
  meta: CriteriaSetMeta;
  issues: CriteriaSetIssue[];
}) {
  const update = (index: number, next: RequiredContentItem) => onChange(items.map((item, i) => (i === index ? next : item)));
  return (
    <EditorCard
      title={`Nội dung bắt buộc (${items.length})`}
      description="Từng nội dung mà điều luật yêu cầu (hoặc thông lệ khuyến nghị) và tiêu chí kiểm tra nội dung đó. Nội dung không có tiêu chí phải ghi lý do."
      actions={
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...items, emptyRequiredContent()])}>
          <Plus size={14} /> Thêm nội dung
        </Button>
      }
    >
      <div className="space-y-3">
        {items.map((item, index) => (
          <article key={index} className="space-y-3 rounded-xl border border-slate-200 p-4">
            <div className="grid gap-3 md:grid-cols-[2fr_1fr_auto]">
              <FormRow label="Nội dung" required>
                <TextInput value={item.content} onChange={(content) => update(index, { ...item, content })} />
              </FormRow>
              <FormRow label="Mức độ">
                <SelectInput<RequiredContentItem["binding"]>
                  value={item.binding}
                  options={[
                    { value: "law", label: "Bắt buộc theo luật" },
                    { value: "practice", label: "Thông lệ" },
                  ]}
                  onChange={(binding) => update(index, { ...item, binding })}
                />
              </FormRow>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="self-end"
                aria-label="Xoá nội dung"
                onClick={() => onChange(items.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </Button>
            </div>
            <ArticleRefEditor value={item.ref} meta={meta} withPoint onChange={(ref) => update(index, { ...item, ref })} />
            <div className="grid gap-3 md:grid-cols-2">
              <FormRow label="Tiêu chí kiểm tra" hint="Mã tiêu chí, cách nhau bằng dấu phẩy; có thể là tiêu chí của nhóm theo điều khoản.">
                <TextInput value={item.checks.join(", ")} onChange={(value) => update(index, { ...item, checks: parseCodes(value) })} />
              </FormRow>
              <FormRow label="Lý do không kiểm tra" hint="Chỉ điền khi không có tiêu chí nào.">
                <TextInput value={item.notChecked} onChange={(notChecked) => update(index, withOptional(item, "notChecked", notChecked))} />
              </FormRow>
            </div>
            <IssueList issues={issuesUnder(issues, `requiredContent.${index}`)} />
          </article>
        ))}
      </div>
    </EditorCard>
  );
}
