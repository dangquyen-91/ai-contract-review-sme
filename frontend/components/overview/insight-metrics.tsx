import type { DashboardInsights } from "@/types/dashboard-insights";
import { dashboardInsightConfig } from "@/config/dashboard-insights";
import { formatInsight } from "@/lib/reports/insight-format";
import {
  Building2,
  ChartNoAxesColumn,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  FileUp,
  Inbox,
  Library,
  Percent,
  Receipt,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Undo2,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { StatCard, StatGrid, type StatTone } from "@/components/ui/stat-card";

const metricVisuals: Record<string, { icon: LucideIcon; tone: StatTone }> = {
  organizations: { icon: Building2, tone: "blue" },
  users: { icon: Users, tone: "blue" },
  uploads: { icon: FileUp, tone: "blue" },
  completed: { icon: CircleCheck, tone: "emerald" },
  failed: { icon: CircleX, tone: "red" },
  successRate: { icon: Percent, tone: "emerald" },
  withViolations: { icon: ShieldAlert, tone: "red" },
  openVerification: { icon: ShieldCheck, tone: "amber" },
  receivedAmount: { icon: Wallet, tone: "violet" },
  paidAmount: { icon: Wallet, tone: "violet" },
  paidOrders: { icon: Receipt, tone: "violet" },
  averageDurationMs: { icon: Timer, tone: "slate" },
  waiting: { icon: Inbox, tone: "amber" },
  inProgress: { icon: ClipboardCheck, tone: "blue" },
  approved: { icon: CircleCheck, tone: "emerald" },
  returned: { icon: Undo2, tone: "red" },
  legalSources: { icon: Library, tone: "blue" },
  inForce: { icon: Scale, tone: "emerald" },
  updated: { icon: RefreshCw, tone: "slate" },
};

function periodHint(current?: boolean) {
  return current ? "Hiện tại" : "Trong kỳ đã chọn";
}

export function InsightMetrics({ data }: { data: DashboardInsights }) {
  const config = dashboardInsightConfig[data.role];
  return (
    <StatGrid label="Chỉ số thống kê">
      {config.metrics.map((metric) => {
        const visual = metricVisuals[metric.key] ?? {
          icon: ChartNoAxesColumn,
          tone: "slate" as const,
        };
        return (
          <StatCard
            key={metric.key}
            label={metric.label}
            value={formatInsight(data.metrics[metric.key], metric.format)}
            hint={periodHint(metric.current)}
            icon={visual.icon}
            tone={visual.tone}
          />
        );
      })}
    </StatGrid>
  );
}
