"use client";

import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { ReportSeriesChart } from "@/components/reports/report-series-chart";
import {
  CHART_GRID,
  ChartTooltip,
  chartTick,
  compactTick,
  type ChartGranularity,
} from "@/components/reports/chart-parts";
import styles from "@/components/reports/reports.module.css";
import { dashboardInsightConfig } from "@/config/dashboard-insights";
import { contractTypeLabels } from "@/config/contract-display";
import {
  approvalRate,
  contractTypeBreakdown,
  waitingTimeBuckets,
  type WaitBucketKey,
} from "@/lib/review/verification-overview-stats";
import type { DashboardInsights } from "@/types/dashboard-insights";
import type { VerificationQueueItem } from "@/types/verification-workspace";

const count = (value: number | null) =>
  value === null ? "—" : value.toLocaleString("vi-VN");
const percent = (value: number) =>
  `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 0 })}%`;

// Wait colors follow the queue badges: neutral, then amber, then the project's destructive red.
const waitColors: Record<WaitBucketKey, string> = {
  lt1h: "#9fb4d6",
  h1to6: "#c9a85e",
  h6to24: "#a86413",
  gt24h: "#b43f55",
};
const TYPE_COLOR = "#2864dc";

export function VerificationOverviewCharts({
  data,
  waiting,
  now,
}: {
  data: DashboardInsights;
  /** Requests waiting in the shared queue, as loaded (at most 100). */
  waiting?: VerificationQueueItem[];
  now: number;
}) {
  return (
    <div className="grid min-w-0 gap-5">
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <ResultTrendChart data={data} />
        <ApprovalRateChart data={data} />
      </div>
      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        <WaitingTimeChart waiting={waiting} now={now} />
        <ContractTypeChart waiting={waiting} />
      </div>
    </div>
  );
}

function ResultTrendChart({ data }: { data: DashboardInsights }) {
  const series = dashboardInsightConfig.expert.series;
  // The backend groups periods longer than a month by month (YYYY-MM).
  const granularity: ChartGranularity =
    data.trend[0]?.date.length === 7 ? "month" : "day";
  const rows = data.trend.map((row) => ({
    ...row,
    label: row.date,
    currentDate: row.date,
  }));
  const finished = (data.metrics.approved ?? 0) + (data.metrics.returned ?? 0);
  return (
    <ReportSeriesChart
      title="Kết quả xác minh theo thời gian"
      description={`Lần xác minh của bạn theo ngày kết thúc. ${granularity === "month" ? "Gộp theo tháng." : "Gộp theo ngày."}`}
      rows={rows}
      series={series}
      granularity={granularity}
      unit="lần"
      summary={{
        value: count(finished),
        caption: "lần xác minh kết thúc",
      }}
    />
  );
}

function ApprovalRateChart({ data }: { data: DashboardInsights }) {
  const [approvedSeries, returnedSeries] = dashboardInsightConfig.expert.series;
  const approved = data.metrics.approved ?? 0;
  const returned = data.metrics.returned ?? 0;
  const rate = approvalRate(approved, returned);
  const slices = [
    { key: "approved", label: approvedSeries.label, value: approved, fill: approvedSeries.color },
    { key: "returned", label: returnedSeries.label, value: returned, fill: returnedSeries.color },
  ];
  return (
    <ChartPanel
      title="Tỷ lệ được duyệt"
      description="Trên các lần xác minh kết thúc trong kỳ."
      summary={
        rate === null
          ? undefined
          : { value: percent(rate), caption: `${count(approved)}/${count(approved + returned)} lần` }
      }
    >
      {rate === null ? (
        <EmptyPanel text="Chưa có lần xác minh nào kết thúc trong kỳ." />
      ) : (
        <>
          <div className="relative mx-auto mt-4 h-52 w-full max-w-56">
            <ChartContainer
              config={Object.fromEntries(
                slices.map((slice) => [slice.key, { label: slice.label, color: slice.fill }]),
              )}
              className="aspect-square h-full w-full"
              role="img"
              aria-label={`Được duyệt ${percent(rate)}: ${slices.map((slice) => `${slice.label} ${slice.value}`).join(", ")}`}
            >
              <PieChart>
                <Pie
                  data={slices.filter((slice) => slice.value > 0)}
                  dataKey="value"
                  nameKey="key"
                  innerRadius="68%"
                  outerRadius="92%"
                  paddingAngle={approved && returned ? 3 : 0}
                  cornerRadius={4}
                  strokeWidth={0}
                  isAnimationActive={false}
                >
                  {slices
                    .filter((slice) => slice.value > 0)
                    .map((slice) => (
                      <Cell key={slice.key} fill={slice.fill} />
                    ))}
                </Pie>
              </PieChart>
            </ChartContainer>
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <strong className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
                {percent(rate)}
              </strong>
              <span className="mt-0.5 text-ui-caption text-muted-foreground">
                được duyệt
              </span>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            {slices.map((slice) => (
              <div
                key={slice.key}
                className="rounded-lg border border-border bg-muted/60 px-3 py-2.5"
              >
                <dd className="m-0 text-xl font-semibold tracking-tight tabular-nums text-foreground">
                  {count(slice.value)}
                </dd>
                <dt className="mt-0.5 flex items-center gap-1.5 text-ui-caption text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className="size-2 rounded-full"
                    style={{ background: slice.fill }}
                  />
                  {slice.label}
                </dt>
              </div>
            ))}
          </dl>
        </>
      )}
    </ChartPanel>
  );
}

function WaitingTimeChart({
  waiting,
  now,
}: {
  waiting?: VerificationQueueItem[];
  now: number;
}) {
  const rows = waiting
    ? waitingTimeBuckets(waiting, now).map((row) => ({
        ...row,
        fill: waitColors[row.key],
      }))
    : [];
  return (
    <ChartPanel
      title="Hàng chờ theo thời gian chờ"
      description="Tính từ lúc người dùng gửi yêu cầu, trên danh sách chờ đã tải."
      summary={
        waiting
          ? { value: count(waiting.length), caption: "yêu cầu đang chờ" }
          : undefined
      }
    >
      {!waiting ? (
        <LoadingPanel />
      ) : waiting.length === 0 ? (
        <EmptyPanel text="Hàng chờ đang trống." />
      ) : (
        <HorizontalBars rows={rows} label="Số yêu cầu" />
      )}
    </ChartPanel>
  );
}

function ContractTypeChart({ waiting }: { waiting?: VerificationQueueItem[] }) {
  const rows = waiting
    ? contractTypeBreakdown(waiting, contractTypeLabels).map((row) => ({
        ...row,
        fill: TYPE_COLOR,
      }))
    : [];
  return (
    <ChartPanel
      title="Hàng chờ theo loại hợp đồng"
      description="Giúp chọn trước những loại hợp đồng bạn quen xử lý."
      summary={
        waiting
          ? { value: count(rows.length), caption: "loại hợp đồng" }
          : undefined
      }
    >
      {!waiting ? (
        <LoadingPanel />
      ) : waiting.length === 0 ? (
        <EmptyPanel text="Hàng chờ đang trống." />
      ) : (
        <HorizontalBars rows={rows} label="Số yêu cầu" />
      )}
    </ChartPanel>
  );
}

function HorizontalBars({
  rows,
  label,
}: {
  rows: { key: string; label: string; value: number; fill: string }[];
  label: string;
}) {
  return (
    <ChartContainer
      config={{ value: { label, color: TYPE_COLOR } }}
      className="mt-4 w-full min-w-0 aspect-auto"
      style={{ height: Math.max(160, rows.length * 44) }}
    >
      <BarChart
        accessibilityLayer
        data={rows}
        layout="vertical"
        barCategoryGap="32%"
        margin={{ left: 0, right: 36, top: 0, bottom: 0 }}
      >
        <CartesianGrid horizontal={false} stroke={CHART_GRID} />
        <XAxis
          type="number"
          allowDecimals={false}
          axisLine={false}
          tickLine={false}
          tick={chartTick}
          tickFormatter={compactTick}
        />
        <YAxis
          type="category"
          dataKey="label"
          axisLine={false}
          tickLine={false}
          width={120}
          tick={{ ...chartTick, fill: "#52607a", fontSize: 11 }}
          tickFormatter={(value) =>
            String(value).length > 20 ? `${String(value).slice(0, 19)}…` : String(value)
          }
        />
        <Tooltip
          cursor={{ fill: "#f3f6fb" }}
          isAnimationActive={false}
          content={(props) => {
            const row = props.payload?.[0]?.payload as (typeof rows)[number] | undefined;
            return (
              <ChartTooltip
                active={props.active}
                row={row}
                title={row?.label ?? ""}
                series={[{ key: "value", label, color: row?.fill ?? TYPE_COLOR }]}
                format={count}
              />
            );
          }}
        />
        <Bar
          dataKey="value"
          radius={[0, 4, 4, 0]}
          maxBarSize={20}
          background={{ fill: "#f4f7fb", radius: 4 }}
          isAnimationActive={false}
        >
          {rows.map((row) => (
            <Cell key={row.key} fill={row.fill} />
          ))}
          <LabelList
            dataKey="value"
            position="right"
            offset={8}
            className="fill-slate-600 text-[11px] tabular-nums"
            formatter={(value) => count(Number(value))}
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

function ChartPanel({
  title,
  description,
  summary,
  children,
}: {
  title: string;
  description: string;
  summary?: { value: string; caption: string };
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={`${styles.panel} ${styles.chart}`}>
      <div className={styles.chartHeader}>
        <div className="min-w-0">
          <h3 className={styles.chartTitle}>{title}</h3>
          <p className={styles.chartDescription}>{description}</p>
        </div>
        {summary && (
          <div className={styles.chartSummary}>
            <strong>{summary.value}</strong>
            <span>{summary.caption}</span>
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

function EmptyPanel({ text }: { text: string }) {
  return (
    <div className={styles.chartEmpty}>
      <p className="text-sm font-medium text-slate-600">{text}</p>
    </div>
  );
}

function LoadingPanel() {
  return (
    <div
      role="status"
      aria-label="Đang tải biểu đồ"
      className="mt-4 h-40 animate-pulse rounded-lg bg-muted motion-reduce:animate-none"
    />
  );
}
