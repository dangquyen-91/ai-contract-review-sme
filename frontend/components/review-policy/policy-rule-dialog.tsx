"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { PolicyContractTypeOptions, PolicyField, PolicyRule, PolicyRuleInput, PolicyTestKind, ReviewPolicyOptions } from "@/types/review-policy";

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase("vi") + text.slice(1);
const formatNumber = (value: number) => value.toLocaleString("vi-VN");

function fieldsFor(kind: PolicyTestKind, fields: PolicyField[]) {
  if (kind === "at_most" || kind === "at_least") return fields.filter((field) => field.numeric);
  if (kind === "is_true" || kind === "is_false") return fields.filter((field) => field.boolean);
  if (kind === "stated") return fields.filter((field) => !field.boolean);
  return [];
}

function suggestedTitle(kind: PolicyTestKind, field: PolicyField | undefined, limit: number | undefined, clauseName: string | undefined) {
  const label = field?.label ?? "";
  const measured = label.replace(/\s+(tối đa|tối thiểu)$/u, "");
  switch (kind) {
    case "stated":
      return label ? `Phải ghi rõ ${lowerFirst(label)}` : "";
    case "at_most":
      return label && limit !== undefined ? `${measured} tối đa ${formatNumber(limit)}${field?.unit ?? ""}` : "";
    case "at_least":
      return label && limit !== undefined ? `${measured} ít nhất ${formatNumber(limit)}${field?.unit ?? ""}` : "";
    case "is_true":
      return label ? `Phải có: ${label}` : "";
    case "is_false":
      return label ? `Không được có: ${label}` : "";
    case "clause_present":
      return clauseName ? `Phải có điều khoản ${lowerFirst(clauseName)}` : "";
  }
}

function groupedFields(fields: PolicyField[]) {
  const groups = new Map<string, PolicyField[]>();
  for (const field of fields) groups.set(field.topic, [...(groups.get(field.topic) ?? []), field]);
  return [...groups];
}

export function PolicyRuleDialog({ options, typeOptions, rule, busy, error, onSave, onClose }: {
  options: ReviewPolicyOptions;
  typeOptions: PolicyContractTypeOptions;
  rule?: PolicyRule;
  busy: boolean;
  error?: string | null;
  onSave: (input: PolicyRuleInput) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [kind, setKind] = useState<PolicyTestKind>(rule?.test.kind ?? "at_most");
  const [fieldKey, setFieldKey] = useState(rule?.test.field ?? "");
  const [limitText, setLimitText] = useState(rule?.test.limit !== undefined ? String(rule.test.limit) : "");
  const [clauseType, setClauseType] = useState(rule?.test.clauseType ?? "");
  const [party, setParty] = useState(rule?.party ?? "");
  const [baseCheck, setBaseCheck] = useState(rule?.baseCheck ?? "");
  const [title, setTitle] = useState(rule?.title ?? "");
  const [reason, setReason] = useState(rule?.reason ?? "");

  const testKind = options.testKinds.find((item) => item.code === kind);
  const fields = fieldsFor(kind, typeOptions.fields);
  const field = fields.find((item) => item.key === fieldKey);
  const numeric = kind === "at_most" || kind === "at_least";
  const limit = limitText.trim() === "" ? undefined : Number(limitText.replace(",", "."));
  const limitInvalid = numeric && (limit === undefined || !Number.isFinite(limit) || limit < 0);
  const bases = numeric && field
    ? typeOptions.checks.filter((check) => check.field === field.key && check.kind === kind && (!party || !check.partyRoles || check.partyRoles.includes(party)))
    : [];
  const base = bases.find((check) => check.code === baseCheck);
  const notStricter = Boolean(base && limit !== undefined && (base.kind === "at_most" ? limit >= base.loosest : limit <= base.loosest));
  const clauseName = options.clauseTypes.find((item) => item.code === clauseType)?.name;
  const suggestion = suggestedTitle(kind, field, limit, clauseName);
  const ready = kind === "clause_present" ? Boolean(clauseType) : Boolean(field) && !limitInvalid && !notStricter;

  function changeKind(next: PolicyTestKind) {
    setKind(next);
    if (!fieldsFor(next, typeOptions.fields).some((item) => item.key === fieldKey)) setFieldKey("");
    if (next !== "at_most" && next !== "at_least") setBaseCheck("");
  }

  function submit() {
    if (!ready) return;
    const test = kind === "clause_present"
      ? { kind, clauseType }
      : numeric
        ? { kind, field: fieldKey, limit }
        : { kind, field: fieldKey };
    const testChanged = !rule || JSON.stringify(rule.test) !== JSON.stringify(test);
    const trimmedTitle = title.trim();
    const keepTitle = trimmedTitle && !(rule && testChanged && trimmedTitle === rule.title);
    onSave({
      ...(rule ? { code: rule.code } : {}),
      contractType: typeOptions.contractType.code,
      ...(party ? { party } : {}),
      ...(keepTitle ? { title: trimmedTitle } : {}),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      ...(base ? { baseCheck: base.code } : {}),
      test,
    });
  }

  const label = "grid gap-1.5 text-ui font-medium text-card-foreground";
  const hint = "m-0 text-ui-meta font-normal leading-5 text-muted-foreground";

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent busy={busy} className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{rule ? `Sửa tiêu chí ${rule.code}` : "Thêm tiêu chí công ty"}</DialogTitle>
          <DialogDescription>Áp dụng cho {lowerFirst(typeOptions.contractType.name)}. AI chấm thêm tiêu chí này trong mọi lượt rà soát hợp đồng loại này của tổ chức.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <label className={label} htmlFor={`${id}-kind`}>
            Yêu cầu
            <NativeSelect id={`${id}-kind`} value={kind} disabled={busy} onChange={(event) => changeKind(event.target.value as PolicyTestKind)}>
              {options.testKinds.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
            </NativeSelect>
          </label>
          {testKind?.needsField ? (
            <label className={label} htmlFor={`${id}-field`}>
              Thông tin trong hợp đồng
              <NativeSelect id={`${id}-field`} value={fieldKey} disabled={busy} onChange={(event) => { setFieldKey(event.target.value); setBaseCheck(""); }}>
                <option value="">Chọn thông tin</option>
                {groupedFields(fields).map(([topic, items]) => (
                  <optgroup key={topic} label={topic}>
                    {items.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                  </optgroup>
                ))}
              </NativeSelect>
              {!fields.length && <span className={hint}>Loại hợp đồng này chưa có thông tin phù hợp với yêu cầu đã chọn.</span>}
            </label>
          ) : (
            <label className={label} htmlFor={`${id}-clause`}>
              Điều khoản
              <NativeSelect id={`${id}-clause`} value={clauseType} disabled={busy} onChange={(event) => setClauseType(event.target.value)}>
                <option value="">Chọn điều khoản</option>
                {options.clauseTypes.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </NativeSelect>
            </label>
          )}
          {numeric && (
            <label className={label} htmlFor={`${id}-limit`}>
              Ngưỡng{field?.unit ? ` (${field.unit.trim()})` : ""}
              <Input id={`${id}-limit`} inputMode="decimal" value={limitText} disabled={busy} aria-invalid={limitInvalid && limitText !== ""} onChange={(event) => setLimitText(event.target.value)} />
              {limitInvalid && limitText !== "" && <span className="text-ui-meta font-normal text-destructive">Ngưỡng phải là số không âm.</span>}
            </label>
          )}
          {bases.length > 0 && (
            <label className={label} htmlFor={`${id}-base`}>
              Siết từ tiêu chí có sẵn
              <NativeSelect id={`${id}-base`} value={baseCheck} disabled={busy} onChange={(event) => setBaseCheck(event.target.value)}>
                <option value="">Không, thêm như tiêu chí riêng</option>
                {bases.map((check) => (
                  <option key={check.code} value={check.code}>
                    {check.code} · {check.title} ({check.kind === "at_most" ? "tối đa" : "tối thiểu"} {formatNumber(check.loosest)}{field?.unit ?? ""})
                  </option>
                ))}
              </NativeSelect>
              <span className={hint}>Khi siết từ tiêu chí có sẵn, ngưỡng của công ty phải chặt hơn ngưỡng chung, và hai tiêu chí được chấm cùng nhau.</span>
              {notStricter && base && (
                <span className="text-ui-meta font-normal text-destructive">
                  Ngưỡng phải {base.kind === "at_most" ? "nhỏ hơn" : "lớn hơn"} {formatNumber(base.loosest)}{field?.unit ?? ""} của {base.code}.
                </span>
              )}
            </label>
          )}
          {typeOptions.parties.length > 0 && (
            <label className={label} htmlFor={`${id}-party`}>
              Chỉ áp dụng khi công ty là
              <NativeSelect id={`${id}-party`} value={party} disabled={busy} onChange={(event) => { setParty(event.target.value); setBaseCheck(""); }}>
                <option value="">Bên nào cũng áp dụng</option>
                {typeOptions.parties.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </NativeSelect>
            </label>
          )}
          <label className={label} htmlFor={`${id}-title`}>
            Tên tiêu chí <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
            <Input id={`${id}-title`} maxLength={300} value={title} placeholder={suggestion || "Hệ thống tự đặt tên theo yêu cầu"} disabled={busy} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className={label} htmlFor={`${id}-reason`}>
            Lý do <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
            <textarea id={`${id}-reason`} maxLength={1000} rows={3} value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)}
              placeholder="Ví dụ: Quy định tài chính nội bộ yêu cầu thu hồi công nợ trong 30 ngày."
              className="min-h-20 rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30" />
            <span className={hint}>Lý do hiện trong kết quả rà soát để nhân viên hiểu vì sao công ty đặt tiêu chí này.</span>
          </label>
          {error && <p role="alert" className="m-0 rounded-lg bg-red-50 p-3 text-ui text-red-800">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Huỷ</Button>
          <Button type="button" loading={busy} disabled={!ready} onClick={submit}>{rule ? "Lưu thay đổi" : "Thêm tiêu chí"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
