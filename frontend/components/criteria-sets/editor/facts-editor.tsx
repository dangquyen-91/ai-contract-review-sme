"use client";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { emptyFact, issuesUnder } from "@/lib/criteria-sets/editor";
import type { CriteriaSetFact, CriteriaSetIssue } from "@/types/criteria-sets";
import { EditorCard, FormRow, IssueList, TextArea, TextInput } from "./editor-controls";

export function FactsEditor({
  facts,
  onChange,
  issues,
}: {
  facts: CriteriaSetFact[];
  onChange: (facts: CriteriaSetFact[]) => void;
  issues: CriteriaSetIssue[];
}) {
  const update = (index: number, patch: Partial<CriteriaSetFact>) =>
    onChange(facts.map((fact, i) => (i === index ? { ...fact, ...patch } : fact)));
  return (
    <EditorCard
      title={`Điều kiện áp dụng (${facts.length})`}
      description="AI đọc hợp đồng và trả lời đúng, sai hoặc chưa rõ cho từng điều kiện. Tiêu chí dùng mã điều kiện để giới hạn phạm vi áp dụng."
      actions={
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...facts, emptyFact()])}>
          <Plus size={14} /> Thêm điều kiện
        </Button>
      }
    >
      <IssueList issues={issues.filter((issue) => !/^\d+/.test(issue.path))} />
      <div className="space-y-3">
        {facts.map((fact, index) => (
          <article key={index} className="space-y-3 rounded-xl border border-slate-200 p-4">
            <div className="grid gap-3 md:grid-cols-[1fr_2fr_auto]">
              <FormRow label="Mã" required>
                <TextInput value={fact.code} placeholder="vd. off_plan_home" onChange={(code) => update(index, { code })} />
              </FormRow>
              <FormRow label="Tên hiển thị" required>
                <TextInput value={fact.label} onChange={(label) => update(index, { label })} />
              </FormRow>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="self-end"
                aria-label={`Xoá điều kiện ${fact.code}`}
                onClick={() => onChange(facts.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </Button>
            </div>
            <FormRow label="Câu lệnh cho AI" required hint="Sửa câu lệnh thì phải chạy thử trước khi áp dụng.">
              <TextArea value={fact.extraction} onChange={(extraction) => update(index, { extraction })} />
            </FormRow>
            <IssueList issues={issuesUnder(issues, String(index))} />
          </article>
        ))}
      </div>
    </EditorCard>
  );
}
