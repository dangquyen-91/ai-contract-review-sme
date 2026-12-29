import type { AiFeature } from "@/types/admin-operations";

export type OperationalReport = {
  role: "administrator" | "owner";
  computedAt: string;
  timezone: string;
  period: {
    days: number;
    from: string;
    toExclusive: string;
    startDate: string;
    endDate: string;
    kind?: ReportFilters["period"];
    anchorDate?: string;
    partial?: boolean;
    nominalEndDate?: string;
  };
  scope: { type: string; organizationId: string | null };
  uploadedContracts: number;
  reviews: {
    completed: number;
    failed: number;
    cancelled: number;
    finished: number;
    queued: number;
    running: number;
    timedReviews: number;
    averageDurationMs: number | null;
    successRate: number | null;
  };
  issues: {
    withViolations: number;
    withIssues: number;
    noIssues: number;
    checkedContracts: number;
    violationRate: number | null;
    percentages?: Record<"withViolations" | "withIssues" | "noIssues", number | null>;
  };
  payments: { amount: number; count: number; unfulfilled: number } | null;
  consumedUnits: { analysis: number; chat: number; drafting: number };
  /** Estimated Gemini cost of the period; only on a system-wide Administrator report. */
  aiCost?: ReportAiCost | null;
  daily: { date: string; completed: number; failed: number }[];
  usage: {
    id: string;
    name: string;
    completed: number;
    failed: number;
    total: number;
  }[];
  organizations: { id: string; name: string }[];
  comparison?: {
    mode: ReportFilters["comparison"];
    period: OperationalReport["period"] | null;
    changes: Record<string, ReportMetricChange>;
    previousIssues: OperationalReport["issues"] | null;
  };
  trend?: {
    granularity: "day" | "week" | "month";
    buckets: {
      index: number;
      label: string;
      current: ReportSeries | null;
      previous: ReportSeries | null;
    }[];
  };
};
type ReportAiTotals = { calls: number; inputTokens: number; outputTokens: number; costVnd: number };
export type ReportAiCost = ReportAiTotals & {
  model: string;
  usdVndRate: number;
  features: (ReportAiTotals & {
    feature: AiFeature;
    units: number | null;
    costPerUnitVnd: number | null;
  })[];
};
export type ReportFilters = {
  period: "week" | "month" | "quarter" | "year" | "custom";
  comparison: "none" | "previous" | "year";
  granularity: "auto" | "day" | "week" | "month";
  anchor?: string;
  start?: string;
  end?: string;
  organizationId?: string;
};
export type ReportMetricChange = {
  current: number | null;
  previous: number | null;
  difference: number | null;
  changePercent: number | null;
  unit: "percent" | "percentage_points";
  status: "comparable" | "no_data" | "no_baseline";
};
export type ReportSeries = {
  date: string;
  uploads: number;
  completed: number;
  failed: number;
  cancelled: number;
  receivedAmount: number | null;
  analysis: number;
  chat: number;
  drafting: number;
  aiCostVnd?: number | null;
  durationSumMs: number;
  timedReviews: number;
  averageDurationMs: number | null;
};
