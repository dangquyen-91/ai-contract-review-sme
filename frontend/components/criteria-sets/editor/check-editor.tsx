"use client";
import { useState } from "react";
import { ChevronDown, ChevronRight, Lock, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useIndustryOptions } from "@/hooks/organizations/use-industry-options";
import { emptyArticle, withOptional } from "@/lib/criteria-sets/editor";
import type {
  CheckGroup,
  CheckReviewStatus,
  FallbackRule,
  CriteriaSetCheck,
  CriteriaSetField,
  CriteriaSetIssue,
  CriteriaSetMeta,
} from "@/types/criteria-sets";
import { ArticleRefEditor } from "./article-ref-editor";
import { BasisEditor } from "./basis-editor";
import { ChipSelect, FormRow, IssueList, SelectInput, TextArea, TextInput } from "./editor-controls";
import { TestEditor } from "./test-editor";

type Props = {
  check: CriteriaSetCheck;
  onChange: (check: CriteriaSetCheck) => void;
  onRemove: () => void;
  fields: CriteriaSetField[];
  meta: CriteriaSetMeta;
  contractType?: string;
  unitClauseTypes: string[];
  published: boolean;
  issues: CriteriaSetIssue[];
};

const statusVariant: Record<CheckReviewStatus, "success" | "neutral" | "warning"> = {
  approved: "success",
  draft: "warning",
  rejected: "neutral",
};

function FallbackRulesEditor({
  rules,
  onChange,
  meta,
  contractTypeOptions,
}: {
  rules: FallbackRule[];
  onChange: (rules: FallbackRule[]) => void;
  meta: CriteriaSetMeta;
  contractTypeOptions: { value: string; label: string }[];
}) {
  const update = (index: number, next: FallbackRule) => onChange(rules.map((rule, i) => (i === index ? next : rule)));
  return (
    <div className="space-y-3">
      {rules.map((rule, index) => (
        <div key={index} className="space-y-3 rounded-xl border border-slate-200 p-3">
          <div className="flex items-start justify-between gap-2">
            <FormRow label="Áp dụng cho loại hợp đồng">
              <ChipSelect options={contractTypeOptions} value={rule.contractTypes} onChange={(contractTypes) => update(index, { ...rule, contractTypes })} />
            </FormRow>
            <Button type="button" variant="ghost" size="icon" aria-label="Bỏ quy định" onClick={() => onChange(rules.filter((_, i) => i !== index))}>
              <Trash2 size={16} />
            </Button>
          </div>
          <FormRow label="Chỉ khi các điều kiện sau đúng">
            <ChipSelect
              options={meta.facts.map((fact) => ({ value: fact.code, label: fact.label }))}
              value={rule.facts ?? []}
              onChange={(facts) => update(index, withOptional(rule, "facts", facts.length ? facts : undefined))}
            />
          </FormRow>
          <FormRow label="Nội dung quy định" required>
            <TextArea value={rule.statement} rows={2} onChange={(statement) => update(index, { ...rule, statement })} />
          </FormRow>
          <ArticleRefEditor value={rule.article} meta={meta} onChange={(article) => update(index, { ...rule, article })} />
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...rules, { contractTypes: contractTypeOptions.map((option) => option.value), statement: "", article: emptyArticle() }])}
      >
        <Plus size={14} /> Thêm quy định
      </Button>
    </div>
  );
}

export function CheckEditor({ check, onChange, onRemove, fields, meta, contractType, unitClauseTypes, published, issues }: Props) {
  const [open, setOpen] = useState(!check.code || issues.length > 0);
  const expanded = open || issues.length > 0;
  const group = meta.checkGroups.find((item) => item.code === check.group);
  const status = meta.reviewStatuses.find((item) => item.code === check.review.status);
  const contractTypes = contractType
    ? meta.contractTypes.filter((type) => type.code === contractType)
    : meta.contractTypes.filter((type) => type.clauseTypes.some((code) => unitClauseTypes.includes(code)));
  const contractTypeOptions = contractTypes.map((type) => ({ value: type.code, label: type.name }));
  const partyOptions = meta.contractTypes
    .filter((type) => check.appliesTo.contractTypes.includes(type.code))
    .flatMap((type) => type.parties.map((party) => ({ value: party.code, label: `${party.name} · ${type.name}` })))
    .filter((option, index, all) => all.findIndex((other) => other.value === option.value) === index);
  const industries = useIndustryOptions();
  const industryNames = (check.appliesTo.industries ?? []).map((code) => industries.find((item) => item.code === code)?.name ?? code);
  const clauseTypesForTest = contractType ? (meta.contractTypes.find((type) => type.code === contractType)?.clauseTypes ?? []) : [];

  return (
    <article className={`rounded-xl border ${issues.length ? "border-red-300" : "border-slate-200"} bg-white`}>
      <button
        type="button"
        className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 text-left"
        aria-expanded={expanded}
        onClick={() => setOpen(!open)}
      >
        <span className="flex min-w-0 flex-1 basis-64 items-center gap-2">
          {expanded ? <ChevronDown size={16} className="shrink-0" /> : <ChevronRight size={16} className="shrink-0" />}
          <code className="shrink-0 font-mono text-sm font-semibold">{check.code || "Mã mới"}</code>
          <span className="truncate text-sm text-slate-700">{check.title || "Tiêu chí chưa có tiêu đề"}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {published && <Lock size={14} className="text-slate-400" aria-label="Đã áp dụng" />}
          {group && <Badge variant="outline">{group.failedLabel}</Badge>}
          {industryNames.length > 0 && <Badge variant="info">Ngành: {industryNames.join(", ")}</Badge>}
          {status && <Badge variant={statusVariant[check.review.status]}>{status.label}</Badge>}
          {issues.length > 0 && <Badge variant="danger">{issues.length} lỗi</Badge>}
        </span>
      </button>

      {expanded && (
        <div className="space-y-5 border-t border-slate-100 px-4 py-4">
          <IssueList issues={issues} />
          <div className="grid gap-3 md:grid-cols-[10rem_1fr]">
            <FormRow label="Mã" required hint={published ? "Đã áp dụng nên không đổi được." : "Dạng TT-01."}>
              <TextInput value={check.code} disabled={published} onChange={(code) => onChange({ ...check, code })} />
            </FormRow>
            <FormRow label="Tiêu đề" required>
              <TextInput value={check.title} onChange={(title) => onChange({ ...check, title })} />
            </FormRow>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <FormRow label="Kết quả khi không đạt">
              <SelectInput<CheckGroup>
                value={check.group}
                options={meta.checkGroups.map((item) => ({ value: item.code, label: item.failedLabel }))}
                onChange={(next) => onChange({ ...check, group: next })}
              />
            </FormRow>
            <FormRow label="Trạng thái" hint="Chỉ tiêu chí đã duyệt mới được chấm.">
              <SelectInput<CheckReviewStatus>
                value={check.review.status}
                options={meta.reviewStatuses.map((item) => ({ value: item.code, label: item.label }))}
                onChange={(next) => onChange({ ...check, review: { ...check.review, status: next } })}
              />
            </FormRow>
            <FormRow label="Ghi chú duyệt">
              <TextInput
                value={check.review.note}
                onChange={(note) => onChange({ ...check, review: withOptional(check.review, "note", note) })}
              />
            </FormRow>
          </div>

          <fieldset className="space-y-3 rounded-xl bg-slate-50/70 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-700">Phạm vi áp dụng</legend>
            <FormRow label="Loại hợp đồng">
              <ChipSelect
                options={contractTypeOptions}
                value={check.appliesTo.contractTypes}
                locked={contractType ? [contractType] : []}
                onChange={(next) => onChange({ ...check, appliesTo: { ...check.appliesTo, contractTypes: next } })}
              />
            </FormRow>
            <FormRow label="Chỉ khi người dùng là" hint="Bỏ trống để áp dụng cho mọi bên.">
              <ChipSelect
                options={partyOptions}
                value={check.appliesTo.partyRoles ?? []}
                emptyText="Chọn loại hợp đồng trước"
                onChange={(next) => onChange({ ...check, appliesTo: withOptional(check.appliesTo, "partyRoles", next.length ? next : undefined) })}
              />
            </FormRow>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <Checkbox
                checked={Boolean(check.appliesTo.requiresUserParty)}
                onCheckedChange={(checked) =>
                  onChange({
                    ...check,
                    appliesTo: withOptional(check.appliesTo, "requiresUserParty", checked === true ? true : undefined),
                  })
                }
              />
              Cần biết người dùng là bên nào (nếu không, báo trung lập)
            </label>
            <FormRow label="Chỉ áp dụng cho ngành" hint="Bỏ trống để áp dụng cho mọi ngành. Tiêu chí có chọn ngành chỉ được chấm khi hợp đồng thuộc ngành đó.">
              <ChipSelect
                options={industries.map((item) => ({ value: item.code, label: item.name }))}
                value={check.appliesTo.industries ?? []}
                onChange={(next) => onChange({ ...check, appliesTo: withOptional(check.appliesTo, "industries", next.length ? next : undefined) })}
              />
            </FormRow>
            <FormRow label="Chỉ khi các điều kiện sau đúng">
              <ChipSelect
                options={meta.facts.map((fact) => ({ value: fact.code, label: fact.label }))}
                value={check.appliesTo.facts ?? []}
                onChange={(next) => onChange({ ...check, appliesTo: withOptional(check.appliesTo, "facts", next.length ? next : undefined) })}
              />
            </FormRow>
          </fieldset>

          <fieldset className="space-y-3 rounded-xl bg-slate-50/70 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-700">Phép kiểm</legend>
            <TestEditor
              test={check.test}
              fields={fields}
              meta={meta}
              contractUnit={Boolean(contractType)}
              clauseTypes={clauseTypesForTest}
              onChange={(test) => onChange({ ...check, test })}
            />
          </fieldset>

          <fieldset className="space-y-3 rounded-xl bg-slate-50/70 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-700">Căn cứ</legend>
            <BasisEditor basis={check.basis} meta={meta} onChange={(basis) => onChange({ ...check, basis })} />
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-slate-700">Nội dung hiển thị khi không đạt</legend>
            <FormRow label="Vì sao quan trọng" required>
              <TextArea value={check.whyItMatters} rows={2} onChange={(whyItMatters) => onChange({ ...check, whyItMatters })} />
            </FormRow>
            <FormRow label="Câu hỏi gợi ý">
              <TextArea value={check.question} rows={2} onChange={(question) => onChange(withOptional(check, "question", question))} />
            </FormRow>
            <FormRow label="Gợi ý sửa">
              <TextArea value={check.suggestion} rows={2} onChange={(suggestion) => onChange(withOptional(check, "suggestion", suggestion))} />
            </FormRow>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-slate-700">Quy định áp dụng khi hợp đồng không thoả thuận</legend>
            <FallbackRulesEditor
              rules={check.fallbackRules ?? []}
              meta={meta}
              contractTypeOptions={contractTypeOptions.filter((option) => check.appliesTo.contractTypes.includes(option.value))}
              onChange={(rules) => onChange(withOptional(check, "fallbackRules", rules.length ? rules : undefined))}
            />
          </fieldset>

          <div className="flex justify-end border-t border-slate-100 pt-3">
            <Button
              type="button"
              variant="ghost"
              disabled={published}
              title={published ? "Tiêu chí đã áp dụng không xoá được; hãy đặt trạng thái Đã tắt." : undefined}
              onClick={onRemove}
            >
              <Trash2 size={16} /> Xoá tiêu chí
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}
