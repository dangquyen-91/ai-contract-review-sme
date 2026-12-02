"use client";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isClausePlaybook, issuesUnder } from "@/lib/playbooks/editor";
import type { Aspect, ClausePlaybookDefinition, ContractPlaybookDefinition, PlaybookIssue, PlaybookMeta } from "@/types/playbooks";
import { ChipSelect, EditorCard, FormRow, IssueList, SelectInput, TextInput } from "./editor-controls";

export function GeneralEditor({
  definition,
  onChange,
  meta,
  unitKey,
  issues,
}: {
  definition: ClausePlaybookDefinition | ContractPlaybookDefinition;
  onChange: (definition: ClausePlaybookDefinition | ContractPlaybookDefinition) => void;
  meta: PlaybookMeta;
  unitKey: string;
  issues: PlaybookIssue[];
}) {
  const rootIssues = issues.filter((issue) => !/^(checks|fields|requiredContent)\./.test(issue.path));
  return (
    <EditorCard title="Thông tin chung">
      <IssueList issues={rootIssues.filter((issue) => !issue.path.startsWith("notApplicable."))} />
      <FormRow label="Tên nhóm tiêu chí" required>
        <TextInput value={definition.title} onChange={(title) => onChange({ ...definition, title })} />
      </FormRow>
      {isClausePlaybook(definition) ? (
        <ClauseFields definition={definition} onChange={onChange} meta={meta} unitKey={unitKey} issues={issues} />
      ) : (
        <FormRow label="Loại hợp đồng" hint="Không đổi được sau khi tạo.">
          <TextInput value={meta.contractTypes.find((type) => type.code === definition.contractType)?.name ?? definition.contractType} disabled onChange={() => undefined} />
        </FormRow>
      )}
    </EditorCard>
  );
}

function ClauseFields({
  definition,
  onChange,
  meta,
  unitKey,
  issues,
}: {
  definition: ClausePlaybookDefinition;
  onChange: (definition: ClausePlaybookDefinition) => void;
  meta: PlaybookMeta;
  unitKey: string;
  issues: PlaybookIssue[];
}) {
  const updateReason = (index: number, patch: Partial<ClausePlaybookDefinition["notApplicable"][number]>) =>
    onChange({
      ...definition,
      notApplicable: definition.notApplicable.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    });
  return (
    <>
      <FormRow
        label="Loại điều khoản áp dụng"
        hint={`Mỗi loại điều khoản chỉ thuộc một nhóm. "${meta.clauseTypes.find((type) => type.code === unitKey)?.name ?? unitKey}" là loại dùng để tạo nhóm nên không bỏ được.`}
      >
        <ChipSelect
          options={meta.clauseTypes.filter((type) => type.code !== "other").map((type) => ({ value: type.code, label: type.name }))}
          value={definition.clauseTypes}
          locked={[unitKey]}
          onChange={(clauseTypes) => onChange({ ...definition, clauseTypes })}
        />
      </FormRow>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-slate-700">Khía cạnh không áp dụng</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange({ ...definition, notApplicable: [...definition.notApplicable, { aspect: "where", reason: "" }] })}
          >
            <Plus size={14} /> Thêm
          </Button>
        </div>
        {definition.notApplicable.map((item, index) => (
          <div key={index} className="grid items-end gap-2 md:grid-cols-[12rem_1fr_auto]">
            <SelectInput<Aspect>
              value={item.aspect}
              options={meta.aspects.map((aspect) => ({ value: aspect.code, label: aspect.label }))}
              onChange={(aspect) => updateReason(index, { aspect })}
            />
            <TextInput value={item.reason} placeholder="Lý do" onChange={(reason) => updateReason(index, { reason })} />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Bỏ khía cạnh"
              onClick={() => onChange({ ...definition, notApplicable: definition.notApplicable.filter((_, i) => i !== index) })}
            >
              <Trash2 size={16} />
            </Button>
          </div>
        ))}
        <IssueList issues={issuesUnder(issues, "notApplicable")} />
      </div>
    </>
  );
}
