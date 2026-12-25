"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { ChartLoading } from "@/components/reports/chart-loading";
import { useDashboardInsights } from "@/hooks/dashboard/use-dashboard-insights";
import { useVerificationOverview } from "@/hooks/expert-verification/use-verification-overview";
import { useRestoreVerificationList } from "@/hooks/expert-verification/use-verification-list-navigation";
import { expertFeedbackKeys } from "@/lib/query-keys/expert-feedback";
import { verificationDate } from "@/lib/review/verification-display";
import { overdueRequests } from "@/lib/review/verification-overview-stats";
import { filterVerificationQueue } from "@/lib/review/verification-queue-list";
import type { InsightPeriod } from "@/types/dashboard-insights";
import { ExpertOwnFeedback } from "./expert-own-feedback";
import { VerificationWorkList } from "./verification-work-list";
import { VerificationOverviewHero } from "./verification-overview-hero";
import { VerificationOverviewMetrics } from "./verification-overview-metrics";

const VerificationOverviewCharts = dynamic(
  () =>
    import("./verification-overview-charts").then(
      (module) => module.VerificationOverviewCharts,
    ),
  { ssr: false, loading: () => <ChartLoading panels={2} /> },
);

const periods: { value: InsightPeriod; label: string }[] = [
  { value: "week", label: "Tuần này" },
  { value: "month", label: "Tháng này" },
  { value: "quarter", label: "Quý này" },
  { value: "year", label: "Năm nay" },
];

export function VerificationOverview() {
  const { assigned, waiting, refreshing, updatedAt, refresh } =
    useVerificationOverview();
  const [period, setPeriod] = useState<InsightPeriod>("month");
  const insights = useDashboardInsights("expert", period);
  const client = useQueryClient();
  const periodId = useId();
  useRestoreVerificationList(
    Boolean(assigned.data && waiting.data && !refreshing),
  );
  // Wait times are measured against the moment the queue was loaded, so they
  // stay stable between renders and move forward with every refetch.
  const now = waiting.dataUpdatedAt;
  const assignedItems = assigned.data
    ? [...assigned.data].sort(
        (left, right) =>
          Date.parse(left.assignedAt ?? left.requestedAt) -
          Date.parse(right.assignedAt ?? right.requestedAt),
      )
    : undefined;
  const waitingItems = waiting.data
    ? filterVerificationQueue(waiting.data, "", "", "oldest")
    : undefined;
  const overdue = waitingItems ? overdueRequests(waitingItems, now) : [];
  const busy = refreshing || insights.isFetching;

  return (
    <div className="grid min-w-0 gap-5 font-sans text-card-foreground">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <p className="m-0 text-ui-caption font-bold uppercase tracking-[0.08em] text-primary">
            Không gian chuyên gia
          </p>
          <h1 className="mb-0 mt-2 text-[clamp(24px,2.2vw,28px)] font-semibold leading-tight tracking-tight">
            Tổng quan xác minh
          </h1>
          <p className="mb-0 mt-1.5 text-ui leading-6 text-muted-foreground">
            Đối chiếu kết quả AI, xác minh từng rủi ro và gửi kết luận cho
            người yêu cầu.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={periodId} className="sr-only">
            Kỳ thống kê
          </label>
          <NativeSelect
            id={periodId}
            value={period}
            onChange={(event) => setPeriod(event.target.value as InsightPeriod)}
            className="h-9"
          >
            {periods.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              void refresh();
              void insights.refetch();
              void client.invalidateQueries({ queryKey: expertFeedbackKeys.all });
            }}
          >
            <RefreshCw
              className={busy ? "animate-spin motion-reduce:animate-none" : ""}
              aria-hidden="true"
            />
            Làm mới
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/expert-verification/reports">
              Báo cáo chi tiết
              <ArrowUpRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </header>

      <VerificationOverviewHero
        current={assignedItems?.[0]}
        overdue={overdue}
        now={now}
        pending={assigned.isPending || waiting.isPending}
        failed={!assigned.data && Boolean(assigned.error)}
      />

      {insights.isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/5 px-5 py-4 text-ui"
        >
          <p className="m-0">{insights.error.message}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void insights.refetch()}
          >
            Thử lại
          </Button>
        </div>
      ) : (
        <VerificationOverviewMetrics
          data={insights.data}
          overdue={waitingItems ? overdue.length : undefined}
        />
      )}

      {insights.data ? (
        <VerificationOverviewCharts
          data={insights.data}
          waiting={waitingItems}
          now={now}
        />
      ) : (
        !insights.isError && <ChartLoading panels={2} />
      )}

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
        <VerificationWorkList
          kind="assigned"
          title="Tiếp tục công việc"
          description="Yêu cầu bạn đã tiếp nhận, nhận sớm nhất lên trước."
          items={assignedItems}
          pending={assigned.isPending}
          error={assigned.error}
          refreshing={assigned.isFetching}
          updatedAt={assigned.dataUpdatedAt}
          onRetry={() => {
            void assigned.refetch();
          }}
        />
        <VerificationWorkList
          kind="waiting"
          title="Yêu cầu chờ lâu nhất"
          description="Tối đa 5 yêu cầu, chờ lâu nhất lên trước."
          items={waitingItems}
          now={now}
          pending={waiting.isPending}
          error={waiting.error}
          refreshing={waiting.isFetching}
          updatedAt={waiting.dataUpdatedAt}
          onRetry={() => {
            void waiting.refetch();
          }}
        />
      </div>

      <ExpertOwnFeedback key={period} period={period} />

      <p className="m-0 text-ui-caption leading-5 text-muted-foreground">
        Số liệu trong các ô và biểu đồ kết quả được tính từ toàn bộ lần xác
        minh phù hợp. Biểu đồ hàng chờ và hai danh sách dùng danh sách đã tải,
        tối đa 100 yêu cầu mỗi nhóm. Tự cập nhật mỗi 15 giây.
        {updatedAt
          ? ` Cập nhật danh sách lúc ${verificationDate(new Date(updatedAt).toISOString())}.`
          : ""}
      </p>
    </div>
  );
}
