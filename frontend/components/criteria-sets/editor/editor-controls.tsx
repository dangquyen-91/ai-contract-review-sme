"use client";
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { NativeSelect } from "@/components/ui/native-select";
import { criteriaSetInputClass } from "@/config/criteria-sets";
import { readableIssuePath } from "@/lib/criteria-sets/editor";
import type { CriteriaSetIssue } from "@/types/criteria-sets";

export function FormRow({ label, hint, required, children }: { label: string; hint?: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700">
        {label}
        {required && (
          <span className="ml-0.5 text-red-600" title="Bắt buộc">
            *<span className="sr-only"> (bắt buộc)</span>
          </span>
        )}
      </span>
      {children}
      {hint && <span className="block text-xs leading-5 text-slate-500">{hint}</span>}
    </label>
  );
}

export function TextInput({
  value,
  onChange,
  disabled,
  placeholder,
  type = "text",
}: {
  value: string | number | undefined;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  type?: "text" | "number";
}) {
  return (
    <input
      type={type}
      className={criteriaSetInputClass}
      value={value ?? ""}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function TextArea({
  value,
  onChange,
  rows = 3,
  placeholder,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
}) {
  return (
    <textarea
      rows={rows}
      className={criteriaSetInputClass}
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function SelectInput<T extends string>({
  value,
  options,
  onChange,
  disabled,
  placeholder,
}: {
  value: T | "";
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <NativeSelect
      className="h-10 w-full"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as T)}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </NativeSelect>
  );
}

export function ChipSelect({
  options,
  value,
  onChange,
  locked = [],
  emptyText = "Chưa chọn",
}: {
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  locked?: string[];
  emptyText?: string;
}) {
  if (!options.length) return <p className="text-xs text-slate-500">{emptyText}</p>;
  if (options.length > COMPACT_AFTER) {
    return <CompactChipSelect options={options} value={value} onChange={onChange} locked={locked} />;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const selected = value.includes(option.value);
        const isLocked = locked.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            disabled={isLocked}
            aria-pressed={selected}
            title={isLocked ? "Không bỏ được mục này" : undefined}
            onClick={() => onChange(selected ? value.filter((item) => item !== option.value) : [...value, option.value])}
            className={`rounded-full border px-3 py-1 text-xs transition ${
              selected
                ? "border-blue-300 bg-blue-50 text-blue-800"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
            } ${isLocked ? "cursor-not-allowed opacity-80" : ""}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const COMPACT_AFTER = 8;

function CompactChipSelect({
  options,
  value,
  onChange,
  locked,
}: {
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  locked: string[];
}) {
  const remaining = options.filter((option) => !value.includes(option.value));
  const labelOf = (code: string) => options.find((option) => option.value === code)?.label ?? code;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {value.map((code) => (
        <span key={code} className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-blue-50 py-1 pl-3 pr-1 text-xs text-blue-800">
          {labelOf(code)}
          {locked.includes(code) ? (
            <span className="px-1" />
          ) : (
            <button
              type="button"
              aria-label={`Bỏ ${labelOf(code)}`}
              className="rounded-full p-0.5 hover:bg-blue-100"
              onClick={() => onChange(value.filter((item) => item !== code))}
            >
              <X size={12} />
            </button>
          )}
        </span>
      ))}
      {remaining.length > 0 && (
        <NativeSelect
          aria-label="Thêm lựa chọn"
          className="h-8 max-w-64 text-xs"
          value=""
          onChange={(event) => event.target.value && onChange([...value, event.target.value])}
        >
          <option value="">+ Thêm…</option>
          {remaining.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      )}
    </div>
  );
}

export function IssueList({ issues }: { issues: CriteriaSetIssue[] }) {
  if (!issues.length) return null;
  return (
    <ul role="alert" className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
      {issues.map((issue, index) => (
        <li key={`${issue.path}-${index}`} title={issue.path || undefined}>
          {issue.path ? <span className="font-semibold">{readableIssuePath(issue.path)}: </span> : null}
          {issue.message}
        </li>
      ))}
    </ul>
  );
}

export function EditorCard({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
