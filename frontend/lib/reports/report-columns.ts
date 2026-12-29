import type { OperationalReport } from "@/types/reports";
import { operationalReportFeatures } from "@/config/report-profiles";

// Keep chart/table/CSV field order and labels consistent. Calculations stay in the backend.
export const reportValueColumns = [
  { key: "uploads", label: "Tải lên" },
  { key: "completed", label: "Thành công" },
  { key: "failed", label: "Thất bại" },
  { key: "cancelled", label: "Đã hủy" },
  { key: "analysis", label: "Lượt rà soát" },
  { key: "chat", label: "Chat" },
  { key: "drafting", label: "Soạn AI" },
  { key: "aiCostVnd", label: "Chi phí AI (VND)" },
] as const;

/** Money columns, written as VND in tables, CSV and Excel. */
export const reportMoneyKeys: readonly string[] = ["aiCostVnd"];

export function visibleReportColumns(report: OperationalReport) {
  const features = operationalReportFeatures(report.role);
  return reportValueColumns.filter((column) =>
    column.key === "aiCostVnd" ? features.aiCost && !!report.aiCost : true,
  );
}

export const reportSeriesKeys = [
  ...reportValueColumns.map((column) => column.key),
  "averageDurationMs",
] as const;
