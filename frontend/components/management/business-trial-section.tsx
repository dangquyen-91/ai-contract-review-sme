"use client";

import { useState } from "react";
import { Controller, useForm, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { CalendarDays, FileSearch, Gift, MessageSquare, PenLine, Pencil, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Limit, SectionTitle } from "@/components/management/plan-catalog-parts";
import { usePlanCatalogActions } from "@/hooks/subscription/use-plan-catalog";
import { isApiClientError } from "@/lib/api/client";
import { formatPlanNumber } from "@/lib/subscription/subscription-plans";
import {
  groupDigits,
  trialChanges,
  trialFormFields,
  trialFormSchema,
  TRIAL_MAX_DAYS,
  type TrialFormValues,
} from "@/schemas/plan-catalog.schema";
import type { CatalogTrial } from "@/types/plan-catalog";

const fields: { key: (typeof trialFormFields)[number]; label: string; hint?: string; suffix?: string }[] = [
  { key: "durationDays", label: "Số ngày dùng thử", hint: `Từ 1 đến ${TRIAL_MAX_DAYS} ngày, tính từ lúc tạo tổ chức.`, suffix: "ngày" },
  { key: "analysisLimit", label: "Lượt rà soát" },
  { key: "draftingLimit", label: "Lượt soạn AI" },
  { key: "chatLimit", label: "Lượt chat", hint: "Cần ít nhất 1 lượt rà soát, soạn hoặc chat." },
  { key: "memberLimit", label: "Số thành viên tối đa", hint: "Từ 1 đến 1.000 thành viên." },
];

const formValues = (trial: CatalogTrial): TrialFormValues => ({
  durationDays: String(trial.durationDays),
  analysisLimit: String(trial.analysisLimit),
  draftingLimit: String(trial.draftingLimit ?? 0),
  chatLimit: String(trial.chatLimit),
  memberLimit: String(trial.memberLimit),
});

/** The business trial: shown with the plans but never sold; the Manager edits its length and limits. */
export function BusinessTrialSection({ trial }: { trial: CatalogTrial }) {
  const [editing, setEditing] = useState(false);
  return (
    <section aria-label="Dùng thử cho tổ chức">
      <SectionTitle
        title="Dùng thử cho tổ chức"
        description="Hệ thống tự cấp một lần cho mỗi chủ tổ chức khi tạo tổ chức. Không bán và không hiện trên trang giá. Thay đổi áp dụng cho tổ chức tạo sau đó."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="flex flex-col rounded-2xl border border-dashed border-[#c9d6ea] bg-[#fafcff] p-5 shadow-[0_3px_14px_-9px_#23416b20]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex whitespace-nowrap rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
                Doanh nghiệp
              </span>
              <span className="inline-flex whitespace-nowrap rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                Không bán
              </span>
            </div>
            <h4 className="mt-2 flex items-center gap-1.5 truncate text-base font-semibold text-slate-900">
              <Gift className="size-4 text-[#2864dc]" aria-hidden="true" />
              {trial.name}
            </h4>
            <p className="truncate text-xs text-slate-400">{trial.code}</p>
          </div>
          <p className="mt-3 flex items-baseline gap-1">
            <span className="text-2xl font-semibold tracking-[-0.5px] tabular-nums text-slate-900">Miễn phí</span>
            <span className="text-xs text-slate-500">/ {formatPlanNumber(trial.durationDays)} ngày</span>
          </p>
          <ul className="mt-4 divide-y divide-[#eef2f7] border-y border-[#eef2f7] text-sm">
            <Limit icon={CalendarDays} label="Thời gian" value={`${formatPlanNumber(trial.durationDays)} ngày`} />
            <Limit icon={FileSearch} label="Rà soát" value={formatPlanNumber(trial.analysisLimit)} />
            <Limit icon={PenLine} label="Soạn AI" value={formatPlanNumber(trial.draftingLimit ?? 0)} />
            <Limit icon={MessageSquare} label="Chat" value={formatPlanNumber(trial.chatLimit)} />
            <Limit icon={Users} label="Thành viên" value={formatPlanNumber(trial.memberLimit)} />
            <Limit
              icon={ShieldCheck}
              label="Chuyên gia"
              value={trial.expertSupport ? <span className="text-emerald-700">Có</span> : <span className="font-normal text-slate-400">Không</span>}
            />
          </ul>
          <div className="mt-4">
            <Button variant="outline" size="sm" className="w-full" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" />Sửa dùng thử
            </Button>
          </div>
        </article>
      </div>
      {editing && <TrialDialog trial={trial} onClose={() => setEditing(false)} />}
    </section>
  );
}

function TrialDialog({ trial, onClose }: { trial: CatalogTrial; onClose: () => void }) {
  const { updateTrial } = usePlanCatalogActions();
  const form = useForm<TrialFormValues>({
    resolver: zodResolver(trialFormSchema),
    mode: "onTouched",
    defaultValues: formValues(trial),
  });
  const {
    control,
    setError,
    formState: { errors, isSubmitting },
  } = form;
  const saving = isSubmitting || updateTrial.isPending;

  const submit = form.handleSubmit(async (values) => {
    const changes = trialChanges(values, {
      durationDays: trial.durationDays,
      analysisLimit: trial.analysisLimit,
      draftingLimit: trial.draftingLimit ?? 0,
      chatLimit: trial.chatLimit,
      memberLimit: trial.memberLimit,
    });
    if (!Object.keys(changes).length) return onClose();
    try {
      await updateTrial.mutateAsync({ trial, changes });
      toast.success("Đã cập nhật gói dùng thử. Tổ chức tạo từ bây giờ nhận hạn mức mới.");
      onClose();
    } catch (failure) {
      if (!isApiClientError(failure)) {
        setError("root.server", { message: "Không thể lưu thay đổi. Vui lòng thử lại." });
        return;
      }
      let placed = false;
      for (const [field, messages] of Object.entries(failure.details ?? {})) {
        if ((trialFormFields as readonly string[]).includes(field) && messages[0]) {
          setError(field as FieldPath<TrialFormValues>, { type: "server", message: messages[0] });
          placed = true;
        }
      }
      if (!placed) setError("root.server", { message: failure.message });
    }
  });

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogTitle>Sửa {trial.name}</DialogTitle>
        <DialogDescription>
          Áp dụng cho tổ chức tạo sau khi lưu. Tổ chức đang dùng thử giữ số ngày và hạn mức lúc được cấp. Gói dùng thử luôn miễn phí và không bán.
        </DialogDescription>
        <form className="grid gap-4" onSubmit={submit} noValidate>
          {fields.map((field) => {
            const error = errors[field.key]?.message;
            const errorId = `trial-${field.key}-error`;
            const hintId = `trial-${field.key}-hint`;
            return (
              <div key={field.key} className="grid gap-1.5 text-sm">
                <label htmlFor={`trial-${field.key}`} className="font-medium">
                  {field.label} <span className="text-red-500">*</span>
                </label>
                <Controller
                  control={control}
                  name={field.key}
                  render={({ field: input }) => (
                    <div className="relative">
                      <Input
                        id={`trial-${field.key}`}
                        ref={input.ref}
                        name={input.name}
                        inputMode="numeric"
                        autoComplete="off"
                        disabled={saving}
                        className={field.suffix ? "pr-14" : undefined}
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? errorId : field.hint ? hintId : undefined}
                        value={groupDigits(input.value)}
                        onBlur={input.onBlur}
                        // Only digits are kept; the dots are added again for display.
                        onChange={(event) => input.onChange(event.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, ""))}
                      />
                      {field.suffix && (
                        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">
                          {field.suffix}
                        </span>
                      )}
                    </div>
                  )}
                />
                {error ? (
                  <p id={errorId} role="alert" className="text-xs text-red-600">{error}</p>
                ) : (
                  field.hint && <span id={hintId} className="text-xs text-slate-500">{field.hint}</span>
                )}
              </div>
            );
          })}
          {errors.root?.server?.message && (
            <p role="alert" className="text-sm text-red-600">{errors.root.server.message}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Hủy</Button>
            <Button type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu thay đổi"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
