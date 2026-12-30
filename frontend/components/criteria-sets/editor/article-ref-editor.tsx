"use client";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { emptyArticle, withOptional } from "@/lib/criteria-sets/editor";
import type { LegalArticleRef, CriteriaSetMeta } from "@/types/criteria-sets";
import { FormRow, SelectInput, TextInput } from "./editor-controls";

type ArticleWithPoint = LegalArticleRef & { point?: string };

const toNumber = (value: string) => (value.trim() === "" ? undefined : Number(value));

export function ArticleRefEditor<T extends ArticleWithPoint>({
  value,
  onChange,
  meta,
  withPoint = false,
}: {
  value: T;
  onChange: (value: T) => void;
  meta: CriteriaSetMeta;
  withPoint?: boolean;
}) {
  return (
    <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 md:grid-cols-6">
      <div className="md:col-span-3">
        <FormRow label="Văn bản">
          <SelectInput
            value={value.sourceCode}
            placeholder="Chọn văn bản"
            options={meta.legalSources.map((source) => ({ value: source.code, label: source.label }))}
            onChange={(sourceCode) => onChange({ ...value, sourceCode })}
          />
        </FormRow>
      </div>
      <FormRow label="Điều">
        <TextInput type="number" value={value.article} onChange={(next) => onChange({ ...value, article: Number(next) })} />
      </FormRow>
      <FormRow label="Khoản">
        <TextInput
          type="number"
          value={value.clause}
          onChange={(next) => onChange(withOptional(value, "clause", toNumber(next) as T["clause"]))}
        />
      </FormRow>
      {withPoint ? (
        <FormRow label="Điểm">
          <TextInput
            value={value.point}
            onChange={(next) => onChange(withOptional(value, "point", next.trim() as T["point"]))}
          />
        </FormRow>
      ) : null}
      <div className="md:col-span-6">
        <FormRow label="Câu neo" required hint="Một đoạn chữ có thật trong điều này; hệ thống dùng nó để xác minh điều luật trong kho pháp lý.">
          <TextInput value={value.verifyText} onChange={(verifyText) => onChange({ ...value, verifyText })} />
        </FormRow>
      </div>
    </div>
  );
}

export function ArticleRefList({
  value,
  onChange,
  meta,
  addLabel,
}: {
  value: LegalArticleRef[];
  onChange: (value: LegalArticleRef[]) => void;
  meta: CriteriaSetMeta;
  addLabel: string;
}) {
  return (
    <div className="space-y-3">
      {value.map((ref, index) => (
        <div key={index} className="flex items-start gap-2">
          <div className="flex-1">
            <ArticleRefEditor
              value={ref}
              meta={meta}
              onChange={(next) => onChange(value.map((item, i) => (i === index ? next : item)))}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Bỏ điều luật"
            onClick={() => onChange(value.filter((_, i) => i !== index))}
          >
            <Trash2 size={16} />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, emptyArticle()])}>
        <Plus size={14} /> {addLabel}
      </Button>
    </div>
  );
}
