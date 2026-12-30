"use client";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { defaultTest, NUMERIC_KINDS, withOptional } from "@/lib/criteria-sets/editor";
import type { CheckTest, CheckTestKind, ConditionOp, FieldCondition, LimitTier, CriteriaSetField, CriteriaSetMeta } from "@/types/criteria-sets";
import { ChipSelect, FormRow, SelectInput, TextInput } from "./editor-controls";

type Props = {
  test: CheckTest;
  onChange: (test: CheckTest) => void;
  fields: CriteriaSetField[];
  meta: CriteriaSetMeta;
  contractUnit: boolean;
  clauseTypes: string[];
};

const fieldOptions = (fields: CriteriaSetField[], numericOnly = false) =>
  fields
    .filter((field) => !numericOnly || NUMERIC_KINDS.includes(field.kind))
    .map((field) => ({ value: field.key, label: `${field.label || field.key} (${field.key})` }));

const numberOrZero = (value: string) => (value.trim() === "" ? 0 : Number(value));

function TiersEditor({
  tiers,
  onChange,
  meta,
}: {
  tiers: LimitTier[];
  onChange: (tiers: LimitTier[]) => void;
  meta: CriteriaSetMeta;
}) {
  return (
    <div className="space-y-3">
      {tiers.map((tier, index) => (
        <div key={index} className="space-y-2 rounded-xl border border-slate-200 p-3">
          <div className="flex items-end gap-2">
            <div className="w-40">
              <FormRow label="Mức">
                <TextInput
                  type="number"
                  value={tier.limit}
                  onChange={(next) => onChange(tiers.map((item, i) => (i === index ? { ...item, limit: numberOrZero(next) } : item)))}
                />
              </FormRow>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Bỏ trường hợp"
              onClick={() => onChange(tiers.filter((_, i) => i !== index))}
            >
              <Trash2 size={16} />
            </Button>
          </div>
          <FormRow label="Áp dụng khi mọi điều kiện sau đúng">
            <ChipSelect
              options={meta.facts.map((fact) => ({ value: fact.code, label: fact.label }))}
              value={tier.facts}
              onChange={(facts) => onChange(tiers.map((item, i) => (i === index ? { ...item, facts } : item)))}
            />
          </FormRow>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...tiers, { facts: [], limit: 0 }])}>
        <Plus size={14} /> Thêm trường hợp
      </Button>
    </div>
  );
}

function ConditionsEditor({
  conditions,
  onChange,
  fields,
  meta,
}: {
  conditions: FieldCondition[];
  onChange: (conditions: FieldCondition[]) => void;
  fields: CriteriaSetField[];
  meta: CriteriaSetMeta;
}) {
  const update = (index: number, next: FieldCondition) => onChange(conditions.map((item, i) => (i === index ? next : item)));
  return (
    <div className="space-y-2">
      {conditions.map((condition, index) => {
        const op = meta.conditionOps.find((item) => item.op === condition.op);
        const numeric = op?.fieldNeed === "numeric";
        const boolean = op?.fieldNeed === "boolean";
        const options = fields
          .filter((field) => (numeric ? NUMERIC_KINDS.includes(field.kind) : boolean ? field.kind === "boolean" : true))
          .map((field) => ({ value: field.key, label: `${field.label || field.key} (${field.key})` }));
        return (
          <div key={index} className="grid items-end gap-2 md:grid-cols-[1fr_1fr_8rem_auto]">
            <FormRow label="Toán tử">
              <SelectInput<ConditionOp>
                value={condition.op}
                options={meta.conditionOps.map((item) => ({ value: item.op, label: item.label }))}
                onChange={(next) => {
                  const needsValue = meta.conditionOps.find((item) => item.op === next)?.needsValue;
                  update(index, needsValue ? { ...condition, op: next, value: condition.value ?? 0 } : withOptional({ ...condition, op: next }, "value", undefined));
                }}
              />
            </FormRow>
            <FormRow label="Trường">
              <SelectInput
                value={condition.field}
                placeholder="Chọn trường"
                options={options}
                onChange={(field) => update(index, { ...condition, field })}
              />
            </FormRow>
            {op?.needsValue ? (
              <FormRow label="Giá trị">
                <TextInput type="number" value={condition.value} onChange={(next) => update(index, { ...condition, value: numberOrZero(next) })} />
              </FormRow>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Bỏ điều kiện"
              onClick={() => onChange(conditions.filter((_, i) => i !== index))}
            >
              <Trash2 size={16} />
            </Button>
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...conditions, { field: fields[0]?.key ?? "", op: "not_stated" }])}
      >
        <Plus size={14} /> Thêm điều kiện
      </Button>
    </div>
  );
}

function TestParams({ test, onChange, fields, meta, clauseTypes }: Omit<Props, "contractUnit">) {
  switch (test.kind) {
    case "stated":
      return (
        <FormRow label="Trường phải có trong hợp đồng">
          <SelectInput value={test.field} placeholder="Chọn trường" options={fieldOptions(fields)} onChange={(field) => onChange({ ...test, field })} />
        </FormRow>
      );
    case "all_stated":
      return (
        <FormRow label="Các trường đều phải có" hint="Chọn ít nhất hai trường.">
          <ChipSelect options={fieldOptions(fields)} value={test.fields} onChange={(next) => onChange({ ...test, fields: next })} />
        </FormRow>
      );
    case "at_most":
    case "at_least":
      return (
        <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
          <FormRow label="Trường số">
            <SelectInput value={test.field} placeholder="Chọn trường" options={fieldOptions(fields, true)} onChange={(field) => onChange({ ...test, field })} />
          </FormRow>
          <FormRow label={test.kind === "at_most" ? "Mức tối đa" : "Mức tối thiểu"}>
            <TextInput type="number" value={test.limit} onChange={(next) => onChange({ ...test, limit: numberOrZero(next) })} />
          </FormRow>
        </div>
      );
    case "at_most_tiered":
    case "at_least_tiered":
      return (
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
            <FormRow label="Trường số">
              <SelectInput value={test.field} placeholder="Chọn trường" options={fieldOptions(fields, true)} onChange={(field) => onChange({ ...test, field })} />
            </FormRow>
            <FormRow label="Mức tuyệt đối" hint="Không bắt buộc; luôn áp dụng dù trường hợp nào.">
              <TextInput
                type="number"
                value={test.absoluteLimit}
                onChange={(next) => onChange(withOptional(test, "absoluteLimit", next.trim() === "" ? undefined : Number(next)))}
              />
            </FormRow>
          </div>
          <TiersEditor tiers={test.tiers} meta={meta} onChange={(tiers) => onChange({ ...test, tiers })} />
        </div>
      );
    case "fails_when_all":
      return (
        <FormRow label="Không đạt khi mọi điều kiện sau cùng đúng">
          <ConditionsEditor conditions={test.conditions} fields={fields} meta={meta} onChange={(conditions) => onChange({ ...test, conditions })} />
        </FormRow>
      );
    case "clause_present":
      return (
        <FormRow label="Hợp đồng phải có điều khoản loại">
          <SelectInput
            value={test.clauseType}
            placeholder="Chọn loại điều khoản"
            options={meta.clauseTypes
              .filter((type) => !clauseTypes.length || clauseTypes.includes(type.code))
              .map((type) => ({ value: type.code, label: type.name }))}
            onChange={(clauseType) => onChange({ ...test, clauseType })}
          />
        </FormRow>
      );
  }
}

export function TestEditor({ test, onChange, fields, meta, contractUnit, clauseTypes }: Props) {
  const kinds = meta.testKinds.filter((kind) => contractUnit || !kind.contractCriteriaSetOnly);
  return (
    <div className="space-y-3">
      <FormRow label="Loại phép kiểm">
        <SelectInput<CheckTestKind>
          value={test.kind}
          options={kinds.map((kind) => ({ value: kind.kind, label: kind.label }))}
          onChange={(kind) => onChange(defaultTest(kind, fields, clauseTypes[0] ?? ""))}
        />
      </FormRow>
      <TestParams test={test} onChange={onChange} fields={fields} meta={meta} clauseTypes={clauseTypes} />
    </div>
  );
}
