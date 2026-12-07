import type { DashboardRole } from "@/config/dashboard-roles";

export type InsightPeriod = "week" | "month" | "quarter" | "year";
export type DashboardInsights = {
  role: DashboardRole;
  scope: {
    type: "personal" | "organization" | "expert" | "system";
    id: string | null;
    // Staff report narrowed to the caller's own work.
    mine?: boolean;
  };
  computedAt: string;
  timezone: string;
  period: {
    kind: InsightPeriod;
    startDate: string;
    endDate: string;
    toExclusive: string;
    partial: boolean;
  };
  metrics: Record<string, number | null>;
  distribution: InsightSlice[];
  trend: { date: string; [key: string]: string | number | null }[];
  /**
   * Extra role-specific breakdowns. Manager: `ingestion`, `payments`, `contractTypes`,
   * `plans`, `reviewHours`, `topOrganizations`, `topReviewers`, `topPayers`.
   */
  breakdowns?: Record<string, InsightSlice[]>;
};
export type InsightSlice = {
  key: string;
  label?: string;
  /** Secondary text, e.g. a user's email in a ranking. */
  detail?: string;
  value: number;
  count?: number;
  /** VND received, when `value` counts orders (plans). */
  amount?: number;
};
