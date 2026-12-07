import { z } from "zod";
import type { CatalogPlan, NewPlan } from "@/types/plan-catalog";
import { PLAN_CODE_PATTERN } from "@/types/subscription";

// Same limits as the backend (planCatalog.validation.ts and planCatalog.service.ts).
export const MIN_PAID_PRICE = 2000;
const MAX_PRICE = 100_000_000;
const MAX_UNITS = 1_000_000;
const MAX_MEMBERS = 1000;
const BUSINESS_TRIAL_CODE = "business_trial";

const formatNumber = (value: number) => value.toLocaleString("vi-VN");

/** Digits grouped by thousands for display, e.g. "100000" → "100.000". */
export function groupDigits(value: string) {
  const digits = value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  return digits ? Number(digits).toLocaleString("vi-VN") : "";
}

/** A whole number typed in a text box, kept as text so an empty box can say what is missing. */
function wholeNumber(label: string, min: number, max: number, unit = "") {
  const Label = `${label[0].toUpperCase()}${label.slice(1)}`;
  return z
    .string()
    .trim()
    .min(1, `Vui lòng nhập ${label}.`)
    .regex(/^\d+$/, `${Label} phải là số nguyên, không âm.`)
    .refine((value) => Number(value) >= min, `${Label} tối thiểu ${formatNumber(min)}${unit}.`)
    .refine((value) => Number(value) <= max, `${Label} tối đa ${formatNumber(max)}${unit}.`);
}

const baseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập mã gói.")
    .regex(PLAN_CODE_PATTERN, "Mã gói dài 3–40 ký tự, bắt đầu bằng chữ thường, chỉ gồm chữ thường không dấu, số và dấu gạch dưới.")
    .refine((code) => code !== BUSINESS_TRIAL_CODE, "Gói dùng thử được hệ thống cấp, không dùng mã này."),
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên gói.")
    .min(2, "Tên gói cần ít nhất 2 ký tự.")
    .max(60, "Tên gói tối đa 60 ký tự."),
  audience: z.enum(["personal", "business"], { message: "Vui lòng chọn loại tài khoản." }),
  price: wholeNumber("giá gói", MIN_PAID_PRICE, MAX_PRICE, " đ"),
  analysisLimit: wholeNumber("lượt rà soát", 0, MAX_UNITS),
  draftingLimit: wholeNumber("lượt soạn AI", 0, MAX_UNITS),
  chatLimit: wholeNumber("lượt chat", 0, MAX_UNITS),
  memberLimit: wholeNumber("số thành viên", 1, MAX_MEMBERS),
  expertSupport: z.boolean(),
});

export type CreatePlanFormValues = z.infer<typeof baseSchema>;

export const emptyCreatePlanForm: CreatePlanFormValues = {
  code: "",
  name: "",
  audience: "business",
  price: "",
  analysisLimit: "",
  draftingLimit: "",
  chatLimit: "",
  memberLimit: "",
  expertSupport: false,
};

/**
 * Validates a new plan against the plans already in the catalog, so taken codes, names and
 * prices are caught before saving. The server checks the same rules again.
 */
export function createPlanFormSchema(plans: CatalogPlan[]) {
  return baseSchema.superRefine((values, context) => {
    const code = values.code.trim();
    const name = values.name.trim().toLocaleLowerCase("vi");
    if (plans.some((plan) => plan.code === code)) {
      context.addIssue({ code: "custom", path: ["code"], message: "Mã gói này đã tồn tại. Vui lòng chọn mã khác." });
    }
    if (name && plans.some((plan) => plan.name.trim().toLocaleLowerCase("vi") === name)) {
      context.addIssue({ code: "custom", path: ["name"], message: "Tên gói này đã được dùng. Vui lòng chọn tên khác." });
    }
    const samePrice = plans.find((plan) => plan.audience === values.audience && String(plan.price) === values.price.trim());
    if (samePrice) {
      context.addIssue({
        code: "custom",
        path: ["price"],
        message: `${samePrice.name} cùng loại tài khoản đã có giá này. Mỗi gói cần một mức giá riêng để xác định nâng hay hạ gói.`,
      });
    }
    if (values.audience === "personal") {
      if (values.memberLimit.trim() !== "1") {
        context.addIssue({ code: "custom", path: ["memberLimit"], message: "Gói cá nhân chỉ có 1 thành viên." });
      }
      if (values.draftingLimit.trim() === "0") {
        context.addIssue({ code: "custom", path: ["draftingLimit"], message: "Gói cá nhân cần ít nhất 1 lượt soạn hợp đồng." });
      }
    }
  });
}

export function toNewPlan(values: CreatePlanFormValues): NewPlan {
  return {
    code: values.code.trim(),
    name: values.name.trim(),
    audience: values.audience,
    price: Number(values.price),
    analysisLimit: Number(values.analysisLimit),
    draftingLimit: Number(values.draftingLimit),
    chatLimit: Number(values.chatLimit),
    memberLimit: Number(values.memberLimit),
    expertSupport: values.expertSupport,
  };
}

/** Which form field a server error belongs to, by its error code or message. */
export function createPlanErrorField(code: string | undefined, message: string): keyof CreatePlanFormValues | null {
  if (code === "PLAN_CODE_TAKEN") return "code";
  if (code === "PLAN_NAME_TAKEN") return "name";
  if (/giá/i.test(message)) return "price";
  if (/thành viên/i.test(message)) return "memberLimit";
  if (/lượt soạn/i.test(message)) return "draftingLimit";
  if (/mã gói/i.test(message)) return "code";
  return null;
}

// Same limits as the backend updateTrialBody (planCatalog.validation.ts).
export const TRIAL_MAX_DAYS = 30;

export const trialFormSchema = z
  .object({
    durationDays: wholeNumber("số ngày dùng thử", 1, TRIAL_MAX_DAYS, " ngày"),
    analysisLimit: wholeNumber("lượt rà soát", 0, MAX_UNITS),
    draftingLimit: wholeNumber("lượt soạn AI", 0, MAX_UNITS),
    chatLimit: wholeNumber("lượt chat", 0, MAX_UNITS),
    memberLimit: wholeNumber("số thành viên", 1, MAX_MEMBERS),
  })
  .superRefine((values, context) => {
    const units = [values.analysisLimit, values.draftingLimit, values.chatLimit];
    if (units.every((value) => /^\d+$/.test(value.trim())) && units.every((value) => Number(value) === 0)) {
      context.addIssue({ code: "custom", path: ["analysisLimit"], message: "Gói dùng thử cần ít nhất 1 lượt rà soát, soạn hoặc chat." });
    }
  });

export type TrialFormValues = z.infer<typeof trialFormSchema>;
export const trialFormFields = ["durationDays", "analysisLimit", "draftingLimit", "chatLimit", "memberLimit"] as const;

/** The fields the Manager changed, as numbers; empty when nothing changed. */
export function trialChanges(values: TrialFormValues, current: Record<(typeof trialFormFields)[number], number>) {
  const changes: Partial<Record<(typeof trialFormFields)[number], number>> = {};
  for (const field of trialFormFields) {
    const next = Number(values[field]);
    if (next !== current[field]) changes[field] = next;
  }
  return changes;
}
