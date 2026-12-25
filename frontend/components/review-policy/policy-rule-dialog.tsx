"use client";

import { useId, useState, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, Info, MinusCircle, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { CLAUSE_SUBJECT, ClauseTypePicker, PolicyFieldPicker } from "./policy-field-picker";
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

type Preview = { passed: string; failed: string; missing?: string };

function previewLines(kind: PolicyTestKind, field: PolicyField | undefined, limit: number | undefined, clauseName: string | undefined): Preview | undefined {
  if (kind === "clause_present") {
    return clauseName
      ? { passed: `Hợp đồng có điều khoản về ${lowerFirst(clauseName)}.`, failed: "Hợp đồng không có điều khoản này." }
      : undefined;
  }
  if (!field) return undefined;
  const name = lowerFirst(measuredLabel(field));
  const amount = limit !== undefined ? `${formatNumber(limit)}${field.unit}` : "…";
  switch (kind) {
    case "at_most":
      return { passed: `Hợp đồng ghi ${name} từ ${amount} trở xuống.`, failed: `Hợp đồng ghi ${name} trên ${amount}.`, missing: `Hợp đồng không ghi ${name}.` };
    case "at_least":
      return { passed: `Hợp đồng ghi ${name} từ ${amount} trở lên.`, failed: `Hợp đồng ghi ${name} dưới ${amount}.`, missing: `Hợp đồng không ghi ${name}.` };
    case "stated":
      return { passed: `Hợp đồng ghi cụ thể ${lowerFirst(field.label)}.`, failed: "Hợp đồng không ghi, để trống hoặc ghi chung chung." };
    case "is_true":
      return { passed: `Hợp đồng có: ${lowerFirst(field.label)}.`, failed: "Hợp đồng không có, hoặc không nhắc tới điều này." };
    case "is_false":
      return { passed: "Hợp đồng không có, hoặc không nhắc tới điều này.", failed: `Hợp đồng có: ${lowerFirst(field.label)}.` };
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

const labelClass = "text-ui font-medium text-card-foreground";
const hintClass = "m-0 text-ui-meta font-normal leading-5 text-muted-foreground";
const pillClass = (selected: boolean) =>
  `inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3.5 py-1.5 text-ui-meta transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/30 ${
    selected ? "border-primary bg-accent font-semibold text-primary" : "border-border bg-card text-card-foreground hover:border-primary"
  } has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60`;

function Step({ number, title, optional, children }: { number: number; title: string; optional?: boolean; children: ReactNode }) {
  return (
    <section className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3">
      <span aria-hidden="true" className="mt-0.5 grid size-7 place-items-center rounded-full bg-slate-100 text-ui-caption font-bold text-slate-600">{number}</span>
      <div className="grid min-w-0 gap-2.5">
        <h3 className="m-0 text-ui font-semibold leading-7">
          {title}
          {optional && <span className="ml-1.5 font-normal text-muted-foreground">(không bắt buộc)</span>}
        </h3>
        {children}
      </div>
    </section>
  );
}

function PillGroup<T extends string>({ name, label, value, choices, busy, onChange }: {
  name: string;
  label: string;
  value: T;
  choices: { value: T; label: string }[];
  busy: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <label key={choice.value} className={pillClass(choice.value === value)}>
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={choice.value === value}
            disabled={busy}
            onChange={() => onChange(choice.value)}
            className="sr-only"
          />
          {choice.label}
        </label>
      ))}
    </div>
  );
}

function BaseCheckNote({ base, bases, unit, notStricter, busy, onPick }: {
  base: PolicyBaseCheck;
  bases: PolicyBaseCheck[];
  unit: string;
  notStricter: boolean;
  busy: boolean;
  onPick: (code: string) => void;
}) {
  const basis = basisKindLabels[base.basisKind as CriterionBasisKind] ?? "Tiêu chí chung";
  return (
    <div className={`grid gap-2 rounded-lg px-3 py-2.5 text-ui-meta leading-5 ${notStricter ? "bg-red-50 text-red-800" : "bg-blue-50 text-blue-900"}`}>
      <p className="m-0 flex gap-2">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          Mức chung đang là <strong className="font-semibold">{baseLimitText(base, unit)}</strong> ({base.code} · {basis}). Công ty chỉ đặt được mức chặt hơn; {base.code} vẫn được chấm riêng.
        </span>
      </p>
      {bases.length > 1 && (
        <NativeSelect value={base.code} disabled={busy} aria-label="Tiêu chí chung liên quan" onChange={(event) => onPick(event.target.value)} className="w-full min-w-0">
          {bases.map((check) => <option key={check.code} value={check.code}>{check.code} · {check.title}</option>)}
        </NativeSelect>
      )}
    </div>
  );
}

function PreviewPanel({ title, preview, missing, scope, topicNote, reason }: {
  title: string;
  preview?: Preview;
  missing?: string;
  scope: string;
  topicNote?: string;
  reason: string;
}) {
  return (
    <aside aria-label="Xem trước tiêu chí" className="grid min-w-0 content-start gap-3 rounded-xl border border-border bg-slate-50 p-4 text-ui-meta leading-5 [overflow-wrap:anywhere] lg:sticky lg:top-0">
      <p className="m-0 text-ui-caption font-semibold tracking-wide text-slate-500 uppercase">Xem trước khi chấm</p>
      {preview ? (
        <>
          <p className="m-0 text-ui font-semibold leading-6 text-card-foreground">{title}</p>
          <ul className="m-0 grid list-none gap-2 p-0">
            <li className="flex gap-2">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              <span><span className="font-semibold text-emerald-700">Đạt:</span> {preview.passed}</span>
            </li>
            <li className="flex gap-2">
              <XCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-rose-600" />
              <span><span className="font-semibold text-rose-700">Không đạt:</span> {preview.failed}</span>
            </li>
            {preview.missing && (
              <li className="flex gap-2 text-slate-600">
                <MinusCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-slate-400" />
                <span><span className="font-semibold">Không áp dụng:</span> {preview.missing}</span>
              </li>
            )}
            {topicNote && (
              <li className="flex gap-2 text-slate-600">
                <MinusCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-slate-400" />
                <span><span className="font-semibold">Không kiểm tra được:</span> {topicNote}</span>
              </li>
            )}
          </ul>
          <p className="m-0 border-t border-border pt-3 text-slate-600">{scope}</p>
          {reason.trim() && <p className="m-0 text-slate-600">Lý do hiển thị cho nhân viên: {reason.trim()}</p>}
        </>
      ) : (
        <p className="m-0 flex gap-2 text-muted-foreground">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{missing ?? "Hoàn tất các bước bên trái để xem tiêu chí được chấm thế nào."}</span>
        </p>
      )}
    </aside>
  );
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
  const [title, setTitle] = useState(() => (hasCustomTitle(rule, typeOptions, options) ? rule?.title ?? "" : ""));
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
  const partyName = typeOptions.parties.find((item) => item.code === party)?.name;

  const stricterText = base ? `${base.kind === "at_most" ? "nhỏ hơn" : "lớn hơn"} ${formatNumber(base.loosest)}${unit}` : "";
  const limitError = !numeric || limitText.trim() === ""
    ? undefined
    : limitInvalid
      ? "Ngưỡng phải là số không âm."
      : notStricter
        ? `Ngưỡng phải ${stricterText} để chặt hơn mức chung.`
        : undefined;
  // The first thing still missing, said in the footer and the preview.
  const missing = !subject
    ? "Chọn thông tin cần kiểm tra ở bước 1."
    : isClause && !clauseType
      ? "Chọn chủ đề của điều khoản."
      : numeric && limitText.trim() === ""
        ? "Nhập ngưỡng của công ty."
        : limitError;
  const ready = !missing && (isClause || (Boolean(field) && kinds.includes(kind)));
  const preview = ready ? previewLines(kind, field, limit, clauseName) : undefined;
  const scope = partyName
    ? `Chỉ chấm khi công ty là ${partyName}; công ty ở bên còn lại thì Không áp dụng.`
    : "Chấm cho mọi hợp đồng loại này, dù công ty ở bên nào.";
  const topicNote = field && !field.topic.startsWith("Hợp đồng") ? `Hợp đồng không có điều khoản nào về ${lowerFirst(field.topic)}.` : undefined;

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

  const hasParties = typeOptions.parties.length > 0;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent busy={busy} className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="border-b border-border px-6 pt-5 pb-4 pr-12">
          <DialogTitle>{rule ? `Sửa tiêu chí ${rule.code}` : "Thêm tiêu chí công ty"}</DialogTitle>
          <DialogDescription>
            Áp dụng cho {lowerFirst(typeOptions.contractType.name)}. AI đọc hợp đồng để lấy thông tin, sau đó hệ thống so với yêu cầu của công ty.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
            <div className="grid min-w-0 gap-6">
              <Step number={1} title="Kiểm tra thông tin nào trong hợp đồng?">
                <label className="sr-only" htmlFor={`${id}-subject`}>Thông tin cần kiểm tra</label>
                <PolicyFieldPicker id={`${id}-subject`} fields={typeOptions.fields} value={subject} busy={busy} onChange={changeSubject} />
                <p className={hintClass}>
                  Thông tin hệ thống đọc được từ {lowerFirst(typeOptions.contractType.name)}
                  {options.industry ? `, gồm cả thông tin riêng của ngành ${options.industry.name}` : ""}. Thiếu thông tin cần dùng thì liên hệ LawScan để bổ sung.
                </p>
              </Step>

              <Step number={2} title={isClause ? "Chủ đề của điều khoản" : "Công ty yêu cầu"}>
                {!subject && <p className={hintClass}>Chọn thông tin ở bước 1 để đặt yêu cầu.</p>}

                {isClause && (
                  <ClauseTypePicker id={`${id}-clause`} clauseTypes={options.clauseTypes} value={clauseType} busy={busy} onChange={setClauseType} />
                )}

                {field && (
                  <div className="grid min-w-0 gap-3">
                    <PillGroup
                      name={`${id}-kind`}
                      label="Loại yêu cầu"
                      value={kind}
                      choices={kinds.map((item) => ({ value: item, label: kindChoices[item].label }))}
                      busy={busy}
                      onChange={(next) => { setKind(next); setBaseChoice(""); }}
                    />
                    <p className={hintClass}>{kindChoices[kind].description}</p>

                    {numeric && (
                      <div className="grid min-w-0 gap-1.5">
                        <label className={labelClass} htmlFor={`${id}-limit`}>
                          {measuredLabel(field)} {kind === "at_most" ? "không quá" : "ít nhất"}
                        </label>
                        <div className="flex max-w-56 items-center gap-2">
                          <Input
                            id={`${id}-limit`}
                            inputMode="decimal"
                            value={limitText}
                            disabled={busy}
                            placeholder={base ? formatNumber(base.loosest) : "Ví dụ: 30"}
                            aria-invalid={Boolean(limitError)}
                            aria-describedby={limitError ? `${id}-limit-error` : undefined}
                            onChange={(event) => setLimitText(event.target.value)}
                            className="tabular-nums"
                          />
                          {unit.trim() && <span className="shrink-0 text-ui text-muted-foreground">{unit.trim()}</span>}
                        </div>
                        {limitError && (
                          <p id={`${id}-limit-error`} className="m-0 text-ui-meta text-destructive">{limitError}</p>
                        )}
                      </div>
                    )}

                    {base && (
                      <BaseCheckNote base={base} bases={bases} unit={unit} notStricter={notStricter} busy={busy} onPick={setBaseChoice} />
                    )}
                  </div>
                )}
              </Step>

              {hasParties && (
                <Step number={3} title="Áp dụng khi công ty là">
                  <PillGroup
                    name={`${id}-party`}
                    label="Bên áp dụng"
                    value={party}
                    choices={[{ value: "", label: "Bên nào cũng áp dụng" }, ...typeOptions.parties.map((item) => ({ value: item.code, label: item.name }))]}
                    busy={busy}
                    onChange={(next) => { setParty(next); setBaseChoice(""); }}
                  />
                  <p className={hintClass}>
                    Là bên của công ty mà nhân viên chọn khi tải hợp đồng lên. Ví dụ khi bán dịch vụ công ty muốn được trả tiền sớm, còn khi thuê dịch vụ thì ngược lại.
                  </p>
                </Step>
              )}

              <Step number={hasParties ? 4 : 3} title="Lý do và tên tiêu chí" optional>
                <div className="grid min-w-0 gap-1.5">
                  <label className={labelClass} htmlFor={`${id}-reason`}>Lý do</label>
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
                  <p className={hintClass}>Hiện trong kết quả rà soát để nhân viên biết tiêu chí lấy từ quy định nào.</p>
                </div>
                <div className="grid min-w-0 gap-1.5">
                  <label className={labelClass} htmlFor={`${id}-title`}>Tên tiêu chí</label>
                  <Input
                    id={`${id}-title`}
                    maxLength={300}
                    value={title}
                    placeholder={suggestion || "Hệ thống tự đặt tên theo yêu cầu"}
                    disabled={busy}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                  <p className={hintClass}>Để trống thì dùng tên hệ thống tự đặt như trong ô.</p>
                </div>
              </Step>
            </div>

            <PreviewPanel
              title={title.trim() || suggestion}
              preview={preview}
              missing={missing}
              scope={scope}
              topicNote={topicNote}
              reason={reason}
            />
          </div>
        </div>

        <DialogFooter className="grid gap-3 border-t border-border bg-card px-6 py-4 sm:flex sm:items-center sm:justify-between">
          <div className="min-w-0 text-ui-meta leading-5">
            {error ? (
              <p role="alert" className="m-0 text-red-700">{error}</p>
            ) : missing ? (
              <p className="m-0 text-muted-foreground">{missing}</p>
            ) : (
              <p className="m-0 text-emerald-700">Tiêu chí đã sẵn sàng để lưu.</p>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:shrink-0">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Huỷ</Button>
            <Button type="button" loading={busy} disabled={!ready} onClick={submit}>{rule ? "Lưu thay đổi" : "Thêm tiêu chí"}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
