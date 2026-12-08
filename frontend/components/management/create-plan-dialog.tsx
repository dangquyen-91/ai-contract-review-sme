"use client";

import { useMemo } from "react";
import { Controller, useForm, useWatch, type FieldPath } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { usePlanCatalogActions } from "@/hooks/subscription/use-plan-catalog";
import { isApiClientError } from "@/lib/api/client";
import {
  createPlanErrorField,
  createPlanFormSchema,
  emptyCreatePlanForm,
  groupDigits,
  toNewPlan,
  type CreatePlanFormValues,
} from "@/schemas/plan-catalog.schema";
import type { CatalogPlan } from "@/types/plan-catalog";
import type { PlanAudience } from "@/types/subscription";

type NumberKey = "price" | "analysisLimit" | "draftingLimit" | "chatLimit" | "memberLimit";
const formFields = new Set<string>(Object.keys(emptyCreatePlanForm));

function numberFields(personal: boolean): { key: NumberKey; label: string; hint?: string }[] {
  return [
    {
      key: "price",
      label: "Giá mỗi tháng",
      hint: "Từ 2.000 đ đến 100.000.000 đ, khác giá các gói cùng loại tài khoản (giá quyết định nâng hay hạ gói).",
    },
    { key: "analysisLimit", label: "Lượt rà soát mỗi tháng" },
    {
      key: "draftingLimit",
      label: "Lượt soạn AI mỗi tháng",
      hint: personal ? "Gói cá nhân cần ít nhất 1 lượt." : undefined,
    },
    { key: "chatLimit", label: "Lượt chat mỗi tháng" },
    {
      key: "memberLimit",
      label: "Số thành viên tối đa",
      hint: personal ? "Gói cá nhân chỉ có 1 thành viên." : "Từ 1 đến 1.000 thành viên.",
    },
  ];
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs text-red-600">
      {message}
    </p>
  );
}

/** Form for a Manager to add a paid plan; the code cannot be changed afterwards. */
export function CreatePlanDialog({
  open,
  plans,
  onClose,
}: {
  open: boolean;
  plans: CatalogPlan[];
  onClose: () => void;
}) {
  const { createPlan } = usePlanCatalogActions();
  const schema = useMemo(() => createPlanFormSchema(plans), [plans]);
  const form = useForm<CreatePlanFormValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: emptyCreatePlanForm,
  });
  const {
    register,
    control,
    setValue,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = form;
  const audience = useWatch({ control, name: "audience" });
  const personal = audience === "personal";
  const saving = isSubmitting || createPlan.isPending;

  const close = () => {
    reset(emptyCreatePlanForm);
    onClose();
  };

  const changeAudience = (next: PlanAudience) => {
    setValue("audience", next, { shouldValidate: true });
    if (next === "personal") setValue("memberLimit", "1", { shouldValidate: true });
  };

  const submit = form.handleSubmit(async (values) => {
    try {
      const plan = await createPlan.mutateAsync(toNewPlan(values));
      toast.success(`Đã thêm ${plan.name}. Gói đã được mở bán.`);
      close();
    } catch (failure) {
      if (!isApiClientError(failure)) {
        setError("root.server", { message: "Không thể thêm gói. Vui lòng thử lại." });
        return;
      }
      let placed = false;
      for (const [field, messages] of Object.entries(failure.details ?? {})) {
        if (formFields.has(field) && messages[0]) {
          setError(field as FieldPath<CreatePlanFormValues>, { type: "server", message: messages[0] });
          placed = true;
        }
      }
      const field = createPlanErrorField(failure.serverCode, failure.message);
      if (!placed && field) {
        setError(field, { type: "server", message: failure.message }, { shouldFocus: true });
        return;
      }
      if (!placed) setError("root.server", { message: failure.message });
    }
  });

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !saving) close(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogTitle>Thêm gói dịch vụ</DialogTitle>
        <DialogDescription>
          Gói mới được mở bán ngay trên trang giá. Mã gói không đổi được sau khi tạo; tên, giá và hạn mức sửa được như các gói khác.
        </DialogDescription>
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <div className="grid gap-1.5 text-sm">
            <label htmlFor="plan-code" className="font-medium">
              Mã gói <span className="text-red-500">*</span>
            </label>
            <Input
              id="plan-code"
              disabled={saving}
              placeholder="vd. business_enterprise"
              maxLength={40}
              autoComplete="off"
              aria-invalid={Boolean(errors.code)}
              aria-describedby={errors.code ? "plan-code-error" : "plan-code-hint"}
              {...register("code", {
                setValueAs: (value: string) => value.trim().toLowerCase(),
              })}
            />
            {errors.code ? (
              <FieldError id="plan-code-error" message={errors.code.message} />
            ) : (
              <span id="plan-code-hint" className="text-xs text-slate-500">
                3–40 ký tự, bắt đầu bằng chữ thường; chỉ gồm chữ thường không dấu, số và dấu gạch dưới.
              </span>
            )}
          </div>

          <div className="grid gap-1.5 text-sm">
            <label htmlFor="plan-name" className="font-medium">
              Tên gói <span className="text-red-500">*</span>
            </label>
            <Input
              id="plan-name"
              disabled={saving}
              maxLength={60}
              placeholder="vd. Doanh nghiệp Lớn"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "plan-name-error" : undefined}
              {...register("name")}
            />
            <FieldError id="plan-name-error" message={errors.name?.message} />
          </div>

          <div className="grid gap-1.5 text-sm">
            <label htmlFor="plan-audience" className="font-medium">
              Loại tài khoản <span className="text-red-500">*</span>
            </label>
            <NativeSelect
              id="plan-audience"
              disabled={saving}
              value={audience}
              onChange={(event) => changeAudience(event.target.value as PlanAudience)}
            >
              <option value="business">Doanh nghiệp</option>
              <option value="personal">Cá nhân</option>
            </NativeSelect>
          </div>

          {numberFields(personal).map((field) => {
            const error = errors[field.key]?.message;
            const errorId = `plan-${field.key}-error`;
            const hintId = `plan-${field.key}-hint`;
            return (
              <div key={field.key} className="grid gap-1.5 text-sm">
                <label htmlFor={`plan-${field.key}`} className="font-medium">
                  {field.label} <span className="text-red-500">*</span>
                </label>
                <Controller
                  control={control}
                  name={field.key}
                  render={({ field: input }) => {
                    const locked = personal && field.key === "memberLimit";
                    const money = field.key === "price";
                    return (
                      <div className="relative">
                        <Input
                          id={`plan-${field.key}`}
                          ref={input.ref}
                          name={input.name}
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder={money ? "vd. 1.499.000" : "0"}
                          disabled={saving}
                          readOnly={locked}
                          className={`${money ? "pr-9" : ""} ${locked ? "bg-slate-50 text-slate-500" : ""}`}
                          aria-invalid={Boolean(error)}
                          aria-describedby={error ? errorId : field.hint ? hintId : undefined}
                          value={groupDigits(input.value)}
                          onBlur={input.onBlur}
                          // Only digits are kept; the dots are added again for display.
                          onChange={(event) => input.onChange(event.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, ""))}
                        />
                        {money && (
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">
                            đ
                          </span>
                        )}
                      </div>
                    );
                  }}
                />
                {error ? (
                  <FieldError id={errorId} message={error} />
                ) : (
                  field.hint && <span id={hintId} className="text-xs text-slate-500">{field.hint}</span>
                )}
              </div>
            );
          })}

          <label className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-[#2864dc]"
              disabled={saving}
              {...register("expertSupport")}
            />
            <span className="font-medium">Có chuyên gia pháp lý xác minh kết quả rà soát</span>
          </label>

          {errors.root?.server?.message && (
            <p role="alert" className="text-sm text-red-600">{errors.root.server.message}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={saving}>Hủy</Button>
            <Button type="submit" disabled={saving}>{saving ? "Đang thêm…" : "Thêm gói"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
