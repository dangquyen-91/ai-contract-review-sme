import { CircleCheck, ClipboardCheck, Inbox, Timer, Undo2 } from "lucide-react";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { formatInsight } from "@/lib/reports/insight-format";
import { approvalRate } from "@/lib/review/verification-overview-stats";
import type { DashboardInsights } from "@/types/dashboard-insights";

const percent = (value: number) =>
  `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 0 })}%`;

/** The five expert numbers from the dashboard insights, as stat cards. */
export function VerificationOverviewMetrics({
  data,
  overdue,
}: {
  data?: DashboardInsights;
  /** Waiting requests older than 24 hours in the loaded queue, if known. */
  overdue?: number;
}) {
  const metrics = data?.metrics;
  const pending = !data;
  const value = (key: string, format?: "duration") =>
    formatInsight(metrics?.[key] ?? null, format);
  const rate = approvalRate(metrics?.approved, metrics?.returned);
  return (
    <StatGrid label="Tình trạng công việc xác minh" busy={pending}>
      <StatCard
        label="Chờ tiếp nhận"
        icon={Inbox}
        tone="amber"
        alert={Boolean(overdue)}
        pending={pending}
        value={value("waiting")}
        hint={
          overdue
            ? `${overdue.toLocaleString("vi-VN")} yêu cầu chờ quá 24 giờ`
            : "Trong hàng chờ chung · hiện tại"
        }
        href="/expert-verification?status=requested"
      />
      <StatCard
        label="Tôi đang xử lý"
        icon={ClipboardCheck}
        tone="blue"
        pending={pending}
        value={value("inProgress")}
        hint="Đã tiếp nhận, chưa hoàn tất · hiện tại"
        href="/expert-verification?status=in_progress"
      />
      <StatCard
        label="Đã duyệt"
        icon={CircleCheck}
        tone="emerald"
        pending={pending}
        value={value("approved")}
        hint={rate === null ? "Trong kỳ đã chọn" : `${percent(rate)} lần xác minh kết thúc`}
      />
      <StatCard
        label="Đã trả lại"
        icon={Undo2}
        tone="red"
        pending={pending}
        value={value("returned")}
        hint="Trong kỳ đã chọn"
      />
      <StatCard
        label="Thời gian xác minh trung bình"
        icon={Timer}
        tone="slate"
        pending={pending}
        value={value("averageDurationMs", "duration")}
        hint="Từ lúc tiếp nhận đến khi kết thúc"
      />
    </StatGrid>
  );
}
