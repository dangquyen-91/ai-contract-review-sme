"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { CLAUSE_SUBJECT, PolicyFieldPicker } from "./policy-field-picker";
import { basisKindLabels } from "@/lib/review/criteria-display";
import type { CriterionBasisKind } from "@/types/criteria";
import type { PolicyBaseCheck, PolicyContractTypeOptions, PolicyField, PolicyRule, PolicyRuleInput, PolicyTestKind, ReviewPolicyOptions } from "@/types/review-policy";

const lowerFirst = (text: string) => text.charAt(0).toLocaleLowerCase("vi") + text.slice(1);
const formatNumber = (value: number) => value.toLocaleString("vi-VN");
const measuredLabel = (field: PolicyField) => field.label.replace(/\s+(tối đa|tối thiểu)$/u, "");

const kindChoices: Record<PolicyTestKind, { label: string; description: string }> = {
  at_most: { label: "Không quá", description: "Hợp đồng ghi lớn hơn ngưỡng thì không đạt." },
  at_least: { label: "Ít nhất", description: "Hợp đồng ghi nhỏ hơn ngưỡng thì không đạt." },
  stated: { label: "Phải ghi rõ", description: "Hợp đồng không ghi, để trống hoặc ghi chung chung thì không đạt." },
  is_true: { label: "Phải có", description: "Hợp đồng không có điều này thì không đạt." },
  is_false: { label: "Không được có", description: "Hợp đồng có điều này thì không đạt." },
  clause_present: { label: "Phải có điều khoản", description: "Hợp đồng không có điều khoản này thì không đạt." },
};

function kindsFor(field: PolicyField | undefined): PolicyTestKind[] {
  if (!field) return [];
  if (field.numeric) return ["at_most", "at_least", "stated"];
  if (field.boolean) return ["is_true", "is_false"];
  return ["stated"];
}

function suggestedTitle(kind: PolicyTestKind, field: PolicyField | undefined, limit: number | undefined, clauseName: string | undefined) {
  if (kind === "clause_present") return clauseName ? `Phải có điều khoản ${lowerFirst(clauseName)}` : "";
  if (!field) return "";
  switch (kind) {
    case "stated":
      return `Phải ghi rõ ${lowerFirst(field.label)}`;
    case "at_most":
      return limit !== undefined ? `${measuredLabel(field)} tối đa ${formatNumber(limit)}${field.unit}` : "";
    case "at_least":
      return limit !== undefined ? `${measuredLabel(field)} ít nhất ${formatNumber(limit)}${field.unit}` : "";
    case "is_true":
      return `Phải có: ${field.label}`;
    case "is_false":
      return `Không được có: ${field.label}`;
  }
}

function previewLines(kind: PolicyTestKind, field: PolicyField | undefined, limit: number | undefined, clauseName: string | undefined) {
  if (kind === "clause_present") {
    return clauseName
      ? { passed: `Hợp đồng có điều khoản về ${lowerFirst(clauseName)}.`, failed: "Hợp đồng không có điều khoản này.", missing: undefined }
      : undefined;
  }
  if (!field) return undefined;
  const name = lowerFirst(measuredLabel(field));
  const amount = limit !== undefined ? `${formatNumber(limit)}${field.unit}` : "…";
  switch (kind) {
    case "at_most":
      return { passed: `Hợp đồng ghi ${name} từ ${amount} trở xuống.`, failed: `Hợp đồng ghi ${name} trên ${amount}.`, missing: `Hợp đồng không ghi ${name}: Không áp dụng.` };
    case "at_least":
      return { passed: `Hợp đồng ghi ${name} từ ${amount} trở lên.`, failed: `Hợp đồng ghi ${name} dưới ${amount}.`, missing: `Hợp đồng không ghi ${name}: Không áp dụng.` };
    case "stated":
      return { passed: `Hợp đồng ghi cụ thể ${lowerFirst(field.label)}.`, failed: "Hợp đồng không ghi, để trống hoặc ghi chung chung.", missing: undefined };
    case "is_true":
      return { passed: `Hợp đồng có: ${lowerFirst(field.label)}.`, failed: "Hợp đồng không có, hoặc không nhắc tới điều này.", missing: undefined };
    case "is_false":
      return { passed: "Hợp đồng không có, hoặc không nhắc tới điều này.", failed: `Hợp đồng có: ${lowerFirst(field.label)}.`, missing: undefined };
  }
}

function hasCustomTitle(rule: PolicyRule | undefined, typeOptions: PolicyContractTypeOptions, options: ReviewPolicyOptions) {
  if (!rule) return false;
  const field = typeOptions.fields.find((item) => item.key === rule.test.field);
  const clauseName = options.clauseTypes.find((item) => item.code === rule.test.clauseType)?.name;
  return rule.title !== suggestedTitle(rule.test.kind, field, rule.test.limit, clauseName);
}

function baseLimitText(base: PolicyBaseCheck, unit: string) {
  const limits = base.limits.map(formatNumber);
  const prefix = base.kind === "at_most" ? "tối đa" : "tối thiểu";
  return limits.length > 1 ? `${prefix} ${limits.join(" / ")}${unit} tuỳ trường hợp` : `${prefix} ${limits[0]}${unit}`;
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
  const [subject, setSubject] = useState(rule ? (rule.test.kind === "clause_present" ? CLAUSE_SUBJECT : rule.test.field ?? "") : "");
  const [kind, setKind] = useState<PolicyTestKind>(rule?.test.kind ?? "at_most");
  const [limitText, setLimitText] = useState(rule?.test.limit !== undefined ? String(rule.test.limit) : "");
  const [clauseType, setClauseType] = useState(rule?.test.clauseType ?? "");
  const [party, setParty] = useState(rule?.party ?? "");
  const [baseChoice, setBaseChoice] = useState(rule?.baseCheck ?? "");
  const [customTitle] = useState(() => hasCustomTitle(rule, typeOptions, options));
  const [title, setTitle] = useState(customTitle ? rule?.title ?? "" : "");
  const [reason, setReason] = useState(rule?.reason ?? "");

  const isClause = subject === CLAUSE_SUBJECT;
  const field = isClause ? undefined : typeOptions.fields.find((item) => item.key === subject);
  const kinds = kindsFor(field);
  const numeric = kind === "at_most" || kind === "at_least";
  const unit = field?.unit ?? "";
  const limit = limitText.trim() === "" ? undefined : Number(limitText.replace(",", "."));
  const limitInvalid = numeric && (limit === undefined || !Number.isFinite(limit) || limit < 0);
  const bases = numeric && field
    ? typeOptions.checks.filter((check) => check.field === field.key && check.kind === kind && (!party || !check.partyRoles || check.partyRoles.includes(party)))
    : [];
  const base = bases.find((check) => check.code === baseChoice) ?? bases[0];
  const notStricter = Boolean(base && limit !== undefined && (base.kind === "at_most" ? limit >= base.loosest : limit <= base.loosest));
  const clauseName = options.clauseTypes.find((item) => item.code === clauseType)?.name;
  const suggestion = suggestedTitle(kind, field, limit, clauseName);
  const ready = isClause ? Boolean(clauseType) : Boolean(field) && kinds.includes(kind) && !limitInvalid && !notStricter;
  const preview = ready ? previewLines(kind, field, limit, clauseName) : undefined;
  const partyName = typeOptions.parties.find((item) => item.code === party)?.name;

  function changeSubject(next: string) {
    setSubject(next);
    if (next === CLAUSE_SUBJECT) {
      setKind("clause_present");
      return;
    }
    const allowed = kindsFor(typeOptions.fields.find((item) => item.key === next));
    if (!allowed.includes(kind)) setKind(allowed[0] ?? "at_most");
    setBaseChoice("");
  }

  function submit() {
    if (!ready) return;
    const test = isClause
      ? { kind: "clause_present" as const, clauseType }
      : numeric
        ? { kind, field: subject, limit }
        : { kind, field: subject };
    const trimmedTitle = title.trim();
    onSave({
      ...(rule ? { code: rule.code } : {}),
      contractType: typeOptions.contractType.code,
      ...(party ? { party } : {}),
      ...(trimmedTitle ? { title: trimmedTitle } : {}),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      ...(base ? { baseCheck: base.code } : {}),
      test,
    });
  }

  const label = "grid min-w-0 gap-1.5 text-ui font-medium text-card-foreground";
  const hint = "m-0 text-ui-meta font-normal leading-5 text-muted-foreground";
  const step = "grid min-w-0 gap-1.5";

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent busy={busy} className="grid-cols-[minmax(0,1fr)] overflow-x-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{rule ? `Sửa tiêu chí ${rule.code}` : "Thêm tiêu chí công ty"}</DialogTitle>
          <DialogDescription>
            Áp dụng cho {lowerFirst(typeOptions.contractType.name)}. Khi rà soát, AI đọc hợp đồng và lấy ra các thông tin bên dưới, sau đó hệ thống so với yêu cầu của công ty.
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-5">
          <div className={step}>
            <label className={label} htmlFor={`${id}-subject`}>1. Hợp đồng nói về điều gì?</label>
            <PolicyFieldPicker id={`${id}-subject`} fields={typeOptions.fields} value={subject} busy={busy} onChange={changeSubject} />
            <p className={hint}>
              Đây là những thông tin hệ thống đọc được từ {lowerFirst(typeOptions.contractType.name)}
              {options.industry ? ` (gồm cả thông tin riêng của ngành ${options.industry.name})` : ""}. Không thấy thông tin cần dùng thì liên hệ LawScan để bổ sung.
            </p>
          </div>

          {isClause && (
            <label className={label} htmlFor={`${id}-clause`}>
              2. Chủ đề của điều khoản
              <NativeSelect className="w-full min-w-0" id={`${id}-clause`} value={clauseType} disabled={busy} onChange={(event) => setClauseType(event.target.value)}>
                <option value="">Chọn chủ đề</option>
                {options.clauseTypes.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </NativeSelect>
            </label>
          )}

          {field && (
            <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
              <legend className="mb-1.5 p-0 text-ui font-medium text-card-foreground">2. Công ty yêu cầu</legend>
              <div className="grid gap-2">
                {kinds.map((item) => {
                  const selected = kind === item;
                  return (
                    <label
                      key={item}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors ${selected ? "border-primary bg-accent" : "border-border bg-card hover:border-primary"}`}
                    >
                      <input
                        type="radio"
                        name={`${id}-kind`}
                        value={item}
                        checked={selected}
                        disabled={busy}
                        onChange={() => { setKind(item); setBaseChoice(""); }}
                        className="mt-0.5 size-4 shrink-0 accent-primary"
                      />
                      <span className="grid min-w-0 gap-0.5">
                        <span className="text-ui font-semibold">{kindChoices[item].label}</span>
                        <span className="text-ui-meta leading-5 text-muted-foreground">{kindChoices[item].description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {numeric && (
                <label className={label} htmlFor={`${id}-limit`}>
                  Ngưỡng{unit.trim() ? ` (${unit.trim()})` : ""}
                  <Input
                    id={`${id}-limit`}
                    inputMode="decimal"
                    value={limitText}
                    disabled={busy}
                    placeholder="Ví dụ: 30"
                    aria-invalid={limitInvalid && limitText !== ""}
                    onChange={(event) => setLimitText(event.target.value)}
                  />
                  {limitInvalid && limitText !== "" && <span className="text-ui-meta font-normal text-destructive">Ngưỡng phải là số không âm.</span>}
                </label>
              )}
              {base && (
                <div className={`rounded-lg px-3 py-2.5 text-ui-meta leading-5 ${notStricter ? "bg-red-50 text-red-800" : "bg-blue-50 text-blue-900"}`}>
                  {bases.length > 1 && (
                    <NativeSelect value={base.code} disabled={busy} aria-label="Tiêu chí chung liên quan" onChange={(event) => setBaseChoice(event.target.value)} className="mb-2 w-full min-w-0">
                      {bases.map((check) => <option key={check.code} value={check.code}>{check.code} · {check.title}</option>)}
                    </NativeSelect>
                  )}
                  <p className="m-0">
                    Tiêu chí chung {base.code} ({basisKindLabels[base.basisKind as CriterionBasisKind] ?? "Tiêu chí chung"}) đã yêu cầu {baseLimitText(base, unit)}.
                    {" "}Ngưỡng của công ty phải {base.kind === "at_most" ? "nhỏ hơn" : "lớn hơn"} {formatNumber(base.loosest)}{unit}, và tiêu chí {base.code} vẫn được chấm riêng.
                  </p>
                </div>
              )}
            </fieldset>
          )}

          {(field || isClause) && typeOptions.parties.length > 0 && (
            <div className={step}>
              <label className={label} htmlFor={`${id}-party`}>3. Áp dụng khi công ty là</label>
              <NativeSelect className="w-full min-w-0" id={`${id}-party`} value={party} disabled={busy} onChange={(event) => { setParty(event.target.value); setBaseChoice(""); }}>
                <option value="">Bên nào cũng áp dụng</option>
                {typeOptions.parties.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
              </NativeSelect>
              <p className={hint}>
                Là bên của công ty mà nhân viên chọn khi tải hợp đồng lên. Ví dụ công ty bán dịch vụ thì muốn khách trả tiền sớm, còn khi thuê dịch vụ thì ngược lại.
              </p>
            </div>
          )}

          {(field || isClause) && (
            <label className={label} htmlFor={`${id}-reason`}>
              4. Lý do <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
              <textarea
                id={`${id}-reason`}
                maxLength={1000}
                rows={2}
                value={reason}
                disabled={busy}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Ví dụ: Quy chế ký kết hợp đồng, Điều 3.1."
                className="min-h-16 rounded-lg border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30"
              />
              <span className={hint}>Hiện trong kết quả rà soát để nhân viên biết tiêu chí lấy từ quy định nào.</span>
            </label>
          )}

          {preview && (
            <section aria-label="Xem trước tiêu chí" className="grid min-w-0 gap-1.5 [overflow-wrap:anywhere] rounded-lg border border-border bg-slate-50 px-3 py-3 text-ui-meta leading-5">
              <p className="m-0 text-ui font-semibold">{title.trim() || suggestion}</p>
              <p className="m-0"><span className="font-semibold text-emerald-700">Đạt:</span> {preview.passed}</p>
              <p className="m-0"><span className="font-semibold text-rose-700">Không đạt:</span> {preview.failed}</p>
              {preview.missing && <p className="m-0 text-slate-600">{preview.missing}</p>}
              {field && !field.topic.startsWith("Hợp đồng") && <p className="m-0 text-slate-600">Hợp đồng không có điều khoản nào về {lowerFirst(field.topic)}: Không kiểm tra được.</p>}
              <p className="m-0 text-slate-600">
                {partyName ? `Chỉ chấm khi công ty là ${partyName}; công ty ở bên còn lại thì Không áp dụng.` : "Chấm cho mọi hợp đồng loại này, dù công ty ở bên nào."}
              </p>
            </section>
          )}

          {(field || isClause) && (
            <details className="group" open={customTitle}>
              <summary className="cursor-pointer text-ui-meta font-medium text-muted-foreground">Tuỳ chỉnh tên tiêu chí</summary>
              <label className={`${label} mt-2`} htmlFor={`${id}-title`}>
                Tên tiêu chí
                <Input id={`${id}-title`} maxLength={300} value={title} placeholder={suggestion || "Hệ thống tự đặt tên theo yêu cầu"} disabled={busy} onChange={(event) => setTitle(event.target.value)} />
                <span className={hint}>Để trống thì hệ thống tự đặt tên như phần xem trước.</span>
              </label>
            </details>
          )}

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
