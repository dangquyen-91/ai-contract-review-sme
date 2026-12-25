import type { CriterionBasisKind, CriterionOutcome, ReviewCriterion } from "@/types/criteria";

export const basisKindLabels: Record<CriterionBasisKind, string> = {
  law: "Quy định pháp luật",
  criterion: "Tiêu chí chuyên môn",
  practice: "Thông lệ",
  policy: "Chính sách hệ thống",
  company: "Chính sách công ty",
};

export const outcomeVariant: Record<CriterionOutcome, "success" | "danger" | "neutral" | "warning"> = {
  passed: "success",
  failed: "danger",
  not_applicable: "neutral",
  not_checked: "warning",
  unverified: "warning",
};

export const outcomeFilters: { value: CriterionOutcome | "all"; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "failed", label: "Không đạt" },
  { value: "passed", label: "Đạt" },
  { value: "unverified", label: "Chưa xác minh được" },
  { value: "not_checked", label: "Không kiểm tra được" },
  { value: "not_applicable", label: "Không áp dụng" },
];

export function formatAmount(value: number, unit?: string) {
  return `${value.toLocaleString("vi-VN")}${unit ?? ""}`;
}

export function companyLimitText(item: { limit: number | null; limitKind: "at_most" | "at_least" | null; unit: string | null }) {
  if (item.limit === null) return null;
  return `${item.limitKind === "at_least" ? "tối thiểu" : "tối đa"} ${formatAmount(item.limit, item.unit ?? undefined)}`;
}

export function observedText(item: Pick<ReviewCriterion, "observed" | "unit">) {
  if (item.observed === undefined) return null;
  if (typeof item.observed === "boolean") return item.observed ? "Có" : "Không";
  return formatAmount(item.observed, item.unit);
}

export function limitText(item: Pick<ReviewCriterion, "limit" | "limitKind" | "unit">) {
  if (item.limit === undefined) return null;
  const prefix = item.limitKind === "at_least" ? "tối thiểu" : item.limitKind === "at_most" ? "tối đa" : "";
  return [prefix, formatAmount(item.limit, item.unit)].filter(Boolean).join(" ");
}
