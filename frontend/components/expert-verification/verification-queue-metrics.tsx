"use client";

import { CircleCheck, ClipboardCheck, Inbox, Timer } from "lucide-react";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { useDashboardInsights } from "@/hooks/dashboard/use-dashboard-insights";
import { useVerificationQueue } from "@/hooks/expert-verification/use-verification-workspace";
import { formatInsight } from "@/lib/reports/insight-format";
import { overdueRequests } from "@/lib/review/verification-overview-stats";

/** Queue page numbers: waiting, overdue, mine in progress, finished this week. */
export function VerificationQueueMetrics() {
  const week = useDashboardInsights("expert", "week");
  // Shares its cache with the "Chờ tiếp nhận" tab, so it is one request in most cases.
  const waiting = useVerificationQueue("requested");
  const metrics = week.data?.metrics;
  const pending = week.isPending;
  const overdue = waiting.data
    ? overdueRequests(waiting.data, waiting.dataUpdatedAt).length
    : undefined;
  const finished =
    metrics && (metrics.approved !== null || metrics.returned !== null)
      ? (metrics.approved ?? 0) + (metrics.returned ?? 0)
      : null;
  return (
    <StatGrid label="Tình trạng hàng chờ" busy={pending || waiting.isPending}>
      <StatCard
        label="Chờ tiếp nhận"
        icon={Inbox}
        tone="amber"
        pending={pending}
        value={formatInsight(metrics?.waiting)}
        hint="Trong hàng chờ chung"
      />
      <StatCard
        label="Chờ quá 24 giờ"
        icon={Timer}
        tone="amber"
        alert={Boolean(overdue)}
        pending={waiting.isPending}
        value={formatInsight(overdue)}
        hint={overdue ? "Nên tiếp nhận trước" : "Không có yêu cầu quá hạn"}
      />
      <StatCard
        label="Tôi đang xử lý"
        icon={ClipboardCheck}
        tone="blue"
        pending={pending}
        value={formatInsight(metrics?.inProgress)}
        hint="Đã tiếp nhận, chưa hoàn tất"
      />
      <StatCard
        label="Hoàn tất tuần này"
        icon={CircleCheck}
        tone="emerald"
        pending={pending}
        value={formatInsight(finished)}
        hint="Đã duyệt hoặc trả lại"
      />
    </StatGrid>
  );
}
