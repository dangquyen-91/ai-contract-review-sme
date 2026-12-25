"use client";

import { useState } from "react";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIndustryOptionsQuery } from "@/hooks/organizations/use-industry-options";
import { IndustryField } from "@/components/organizations/industry-input";
import { licenseFileError, licenseTypes } from "@/lib/organizations/verification";
import { industryValue } from "@/lib/organizations/industry";
import {
  organizationCreateFormSchema,
  type OrganizationCreateFormValues,
} from "@/schemas/organization.schema";

import { OrganizationAddressFields } from "./organization-address-fields";

export function OrganizationCreateForm({
  error,
  isSubmitting,
  setupCompleted,
  onChange,
  onSubmit,
  onBack,
  showHeader = true,
}: {
  error: string;
  isSubmitting: boolean;
  setupCompleted: boolean;
  onChange: () => void;
  onSubmit: (values: OrganizationCreateFormValues, license?: File) => void;
  /** Omitted inside a dialog, which closes instead of going back. */
  onBack?: () => void;
  /** A dialog shows its own title. */
  showHeader?: boolean;
}) {
  const { industries } = useIndustryOptionsQuery();
  const form = useForm<OrganizationCreateFormValues>({
    resolver: zodResolver(organizationCreateFormSchema),
    defaultValues: {
      name: "",
      taxCode: "",
      industry: "",
      provinceCode: "",
      wardCode: "",
      addressLine: "",
    },
  });
  const [license, setLicense] = useState<File>();
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const errors = form.formState.errors;
  const disabled = isSubmitting || setupCompleted;

  return (
    <>
      {onBack && (
        <button
          type="button"
          disabled={disabled}
          onClick={onBack}
          className="mb-7 inline-flex items-center gap-2 rounded text-xs font-medium text-slate-500 transition-colors hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-500 disabled:opacity-50"
        >
          <ArrowLeft size={15} />
          Quay lại lựa chọn
        </button>
      )}
      {showHeader && (
        <header>
          <div className="mb-4 flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl border border-blue-100 bg-blue-50 text-blue-600">
              <Building2 size={22} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <p className="text-[11px] font-semibold uppercase tracking-[1.2px] text-blue-600">
              Không gian làm việc chung
            </p>
          </div>
          <h1 className="text-[clamp(30px,3.5vw,44px)] font-semibold leading-tight tracking-[-1.3px] text-slate-900">
            Tạo doanh nghiệp của bạn
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-slate-500">
            Điền thông tin để thiết lập không gian làm việc cho đội ngũ. Bạn có
            thể cập nhật các thông tin này sau trong phần quản trị.
          </p>
        </header>
      )}
      <FormProvider {...form}>
        <form
          className={`${showHeader ? "mt-7" : ""} grid gap-5`}
          onSubmit={form.handleSubmit((values) =>
            onSubmit({ ...values, industry: industryValue(values.industry, industries) }, license),
          )}
          onChange={onChange}
          noValidate
        >
          <fieldset
            disabled={disabled}
            className="grid min-w-0 gap-4 sm:grid-cols-2"
          >
            <div className="grid gap-2 sm:col-span-2">
              <label
                htmlFor="organization-name"
                className="text-sm font-medium text-slate-700"
              >
                Tên doanh nghiệp <span className="text-red-500">*</span>
              </label>
              <Input
                id="organization-name"
                autoFocus
                autoComplete="organization"
                placeholder="Ví dụ: Công ty TNHH Minh Tâm"
                required
                minLength={2}
                maxLength={200}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={
                  errors.name ? "organization-name-error" : undefined
                }
                {...form.register("name")}
              />
              {errors.name && (
                <p
                  id="organization-name-error"
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {errors.name.message}
                </p>
              )}
            </div>
            <div className="grid content-start gap-2">
              <label
                htmlFor="organization-tax-code"
                className="text-sm font-medium text-slate-700"
              >
                Mã số thuế <span className="text-red-500">*</span>
              </label>
              <Input
                id="organization-tax-code"
                required
                placeholder="Ví dụ: 0312345673"
                maxLength={50}
                aria-invalid={Boolean(errors.taxCode)}
                aria-describedby={
                  errors.taxCode ? "organization-tax-code-error" : "organization-tax-code-hint"
                }
                {...form.register("taxCode")}
              />
              <p id="organization-tax-code-hint" className="text-xs leading-5 text-slate-500">
                Tên và mã số thuế phải khớp với giấy phép kinh doanh.
              </p>
              {errors.taxCode && (
                <p
                  id="organization-tax-code-error"
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {errors.taxCode.message}
                </p>
              )}
            </div>
            <div className="grid content-start gap-2">
              <label
                htmlFor="organization-industry"
                className="text-sm font-medium text-slate-700"
              >
                Ngành kinh doanh <span className="text-red-500">*</span>
              </label>
              <Controller
                control={form.control}
                name="industry"
                render={({ field }) => (
                  <IndustryField
                    id="organization-industry"
                    required
                    disabled={disabled}
                    options={industries}
                    className="h-12 min-w-0 w-full rounded-[10px] border border-input bg-card px-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                    invalid={Boolean(errors.industry)}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                )}
              />
              <p className="m-0 text-xs text-muted-foreground">
                Ngành không thay đổi được sau khi tạo tổ chức.
              </p>
              {errors.industry && (
                <p role="alert" className="text-xs text-destructive">
                  {errors.industry.message}
                </p>
              )}
            </div>
            <OrganizationAddressFields disabled={disabled} />
            <div className="grid gap-2 border-t border-slate-100 pt-4 sm:col-span-2">
              <label htmlFor="organization-license" className="text-sm font-medium text-slate-700">
                Giấy phép kinh doanh <span className="font-normal text-slate-500">(không bắt buộc)</span>
              </label>
              <input
                id="organization-license"
                type="file"
                accept={licenseTypes.join(",")}
                aria-invalid={Boolean(licenseError)}
                aria-describedby="organization-license-hint"
                className="w-full min-w-0 rounded-[10px] border border-input bg-card p-2.5 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-blue-700 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  const problem = file ? licenseFileError(file) : null;
                  setLicenseError(problem);
                  setLicense(problem ? undefined : file);
                  // Never leave a refused file looking selected.
                  if (problem) event.target.value = "";
                }}
              />
              <p id="organization-license-hint" className="text-xs leading-5 text-slate-500">
                PDF, PNG hoặc JPG, tối đa 10 MB. Cần được duyệt để dùng AI; 7 ngày dùng thử bắt đầu từ ngày duyệt. Bạn có thể gửi sau trong phần quản trị.
              </p>
              {licenseError && <p role="alert" className="text-xs text-destructive">{licenseError}</p>}
            </div>
          </fieldset>
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-red-100 bg-red-50 px-3 py-2.5 text-sm leading-6 text-destructive"
            >
              {error}
            </p>
          )}
          <Button
            type="submit"
            className="w-full justify-between"
            disabled={isSubmitting}
            loading={isSubmitting}
          >
            <span>
              {setupCompleted ? "Hoàn tất thiết lập" : "Tạo doanh nghiệp"}
            </span>
            <ArrowRight size={17} aria-hidden="true" />
          </Button>
          <p className="text-center text-xs leading-5 text-slate-400">
            Bạn sẽ là chủ doanh nghiệp và có thể mời thành viên sau khi tạo.
          </p>
        </form>
      </FormProvider>
    </>
  );
}
