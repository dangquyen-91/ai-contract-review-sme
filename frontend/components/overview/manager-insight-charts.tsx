"use client";

import { ReportSeriesChart } from "@/components/reports/report-series-chart";
import type { ChartGranularity } from "@/components/reports/chart-parts";
import styles from "@/components/reports/reports.module.css";
import { contractTypeLabels } from "@/config/contract-display";
import type { DashboardInsights, InsightSlice } from "@/types/dashboard-insights";

const BLUE = "#2a78d6";
const GREEN = "#1baf7a";

const paymentPurposes: Record<string, { label: string; color: string }> = {
  subscription: { label: "Gói dịch vụ", color: BLUE },
  top_up: { label: "Gói mua thêm", color: GREEN },
  contract_review: { label: "Rà soát lẻ theo hợp đồng", color: "#6250d6" },
};

const ingestionStates: Record<string, { label: string; color: string }> = {
  completed: { label: "Đã nạp xong", color: "#91aa8d" },
  queued: { label: "Đang chờ", color: "#9fb4d6" },
  running: { label: "Đang xử lý", color: BLUE },
  paused: { label: "Tạm dừng", color: "#c9a85e" },
  failed: { label: "Thất bại", color: "#b65c52" },
  none: { label: "Chưa nạp", color: "#cfd6e0" },
};

const count = (value: number) => value.toLocaleString("vi-VN");
const money = (value: number) => `${value.toLocaleString("vi-VN")} đ`;
const moneyTick = (value: number) =>
  value >= 1_000_000
    ? `${(value / 1_000_000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}tr`
    : value >= 1_000
      ? `${(value / 1_000).toLocaleString("vi-VN", { maximumFractionDigits: 0 })}k`
      : String(value);
const share = (value: number, total: number) =>
  total
    ? `${((value / total) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`
    : "—";

/** Charts the manager report adds below the legal-source charts. */
export function ManagerInsightCharts({ data }: { data: DashboardInsights }) {
  // The backend groups periods longer than a month by month (YYYY-MM).
  const granularity: ChartGranularity =
    data.trend[0]?.date.length === 7 ? "month" : "day";
  const rows = data.trend.map((row) => ({
    ...row,
    label: row.date,
    currentDate: row.date,
  }));
  const description =
    granularity === "month" ? "Gộp theo tháng." : "Gộp theo ngày.";
  const shared = { rows, granularity, description };
  return (
    <div className="grid min-w-0 gap-5 xl:grid-cols-2">
      <ReportSeriesChart
        {...shared}
        title="Thanh toán đã nhận"
        description="Tiền VND đã xác nhận, theo ngày thanh toán; không phải lợi nhuận."
        series={[{ key: "paidAmount", label: "Thanh toán đã nhận", color: BLUE }]}
        formatValue={money}
        formatTick={moneyTick}
        summary={{
          value: money(data.metrics.paidAmount ?? 0),
          caption: `${count(data.metrics.paidOrders ?? 0)} giao dịch`,
        }}
      />
      <ReportSeriesChart
        {...shared}
        title="Tổ chức mới"
        chartType="line"
        series={[
          { key: "newOrganizations", label: "Tổ chức mới", color: GREEN },
        ]}
        unit="tổ chức"
        summary={{
          value: count(
            data.trend.reduce(
              (sum, row) => sum + (Number(row.newOrganizations) || 0),
              0,
            ),
          ),
          caption: "tổ chức tạo trong kỳ",
        }}
      />
      <PaymentPurposes slices={data.breakdowns?.payments ?? []} />
      <IngestionStatus slices={data.breakdowns?.ingestion ?? []} />
      <ManagerRankings breakdowns={data.breakdowns ?? {}} />
    </div>
  );
}

type RankedRow = {
  key: string;
  label: string;
  detail?: string;
  value: number;
  caption?: string;
};

/** Rankings of the period: what is reviewed and bought most, when, and by whom. */
function ManagerRankings({
  breakdowns,
}: {
  breakdowns: Record<string, InsightSlice[]>;
}) {
  const contractTypes = (breakdowns.contractTypes ?? []).map((row) => ({
    key: row.key,
    label: contractTypeLabels[row.key] ?? "Chưa xác định loại",
    value: row.value,
  }));
  const plans = (breakdowns.plans ?? []).map((row) => ({
    key: row.key,
    label: row.label ?? row.key,
    value: row.value,
    caption: money(row.amount ?? 0),
  }));
  const people = (rows: InsightSlice[], caption: (row: InsightSlice) => string) =>
    rows.map((row) => ({
      key: row.key,
      label: row.label ?? row.key,
      detail: row.detail,
      value: row.value,
      caption: caption(row),
    }));
  return (
    <>
      <RankedList
        title="Loại hợp đồng được rà soát nhiều nhất"
        description="Lượt rà soát hoàn tất trong kỳ, theo loại hợp đồng đã xác nhận."
        rows={contractTypes}
        format={(value) => `${count(value)} lượt`}
        empty="Chưa có lượt rà soát hoàn tất trong kỳ"
      />
      <RankedList
        title="Gói được mua nhiều nhất"
        description="Đơn gói dịch vụ đã thanh toán trong kỳ (mua mới, gia hạn, đổi gói)."
        rows={plans}
        format={(value) => `${count(value)} đơn`}
        color={GREEN}
        empty="Chưa có đơn gói dịch vụ trong kỳ"
      />
      <ReviewHours slices={breakdowns.reviewHours ?? []} />
      <RankedList
        title="Công ty thanh toán nhiều nhất"
        description="Top 5 công ty theo tiền đã nhận trong kỳ, gộp theo mã số thuế; không gồm tài khoản cá nhân."
        rows={people(
          breakdowns.topOrganizations ?? [],
          (row) => `${count(row.count ?? 0)} giao dịch`,
        )}
        format={money}
        empty="Chưa có tổ chức thanh toán trong kỳ"
      />
      <RankedList
        title="Người dùng rà soát nhiều nhất"
        description="Top 5 người yêu cầu rà soát, theo lượt hoàn tất trong kỳ; không gồm tài khoản đã xóa."
        rows={people(breakdowns.topReviewers ?? [], () => "")}
        format={(value) => `${count(value)} lượt`}
        color={GREEN}
        empty="Chưa có lượt rà soát hoàn tất trong kỳ"
      />
      <RankedList
        title="Người dùng thanh toán nhiều nhất"
        description="Top 5 người tạo đơn, theo tiền đã nhận trong kỳ; không gồm tài khoản đã xóa."
        rows={people(
          breakdowns.topPayers ?? [],
          (row) => `${count(row.count ?? 0)} giao dịch`,
        )}
        format={money}
        color="#6250d6"
        empty="Chưa có thanh toán trong kỳ"
      />
    </>
  );
}

function RankedList({
  title,
  description,
  rows,
  format,
  empty,
  color = BLUE,
}: {
  title: string;
  description: string;
  rows: RankedRow[];
  format: (value: number) => string;
  empty: string;
  color?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <section aria-label={title} className={`${styles.panel} ${styles.chart}`}>
      <div className={styles.chartHeader}>
        <div className="min-w-0">
          <h3 className={styles.chartTitle}>{title}</h3>
          <p className={styles.chartDescription}>{description}</p>
        </div>
      </div>
      {!rows.length ? (
        <div className={styles.chartEmpty} data-size="sm">
          <p className="text-sm font-medium text-slate-600">{empty}</p>
        </div>
      ) : (
        <ol className="mt-3 divide-y divide-slate-100">
          {rows.map((row, index) => (
            <li
              key={row.key}
              className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-3 py-3 text-sm"
            >
              <span className="text-xs font-semibold tabular-nums text-slate-400">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-700">
                  {row.label}
                </p>
                {row.detail && (
                  <p className="truncate text-[11px] text-slate-400">
                    {row.detail}
                  </p>
                )}
                <div
                  className={styles.rankTrack}
                  role="img"
                  aria-label={`${row.label}: ${format(row.value)}`}
                  style={{ width: `${(row.value / max) * 100}%` }}
                >
                  {row.value > 0 && (
                    <span style={{ flexGrow: 1, background: color }} />
                  )}
                </div>
              </div>
              <div className="text-right">
                <strong className="block text-sm font-semibold tabular-nums text-slate-800">
                  {format(row.value)}
                </strong>
                {row.caption && (
                  <span className="text-[10px] tabular-nums text-slate-400">
                    {row.caption}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const hourLabel = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

function ReviewHours({ slices }: { slices: InsightSlice[] }) {
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    value: slices.find((row) => row.key === String(hour))?.value ?? 0,
  }));
  const total = hours.reduce((sum, row) => sum + row.value, 0);
  const max = Math.max(1, ...hours.map((row) => row.value));
  const peak = hours.reduce((best, row) => (row.value > best.value ? row : best));
  return (
    <section
      aria-label="Khung giờ rà soát"
      className={`${styles.panel} ${styles.chart}`}
    >
      <div className={styles.chartHeader}>
        <div className="min-w-0">
          <h3 className={styles.chartTitle}>Khung giờ rà soát nhiều nhất</h3>
          <p className={styles.chartDescription}>
            Lượt yêu cầu rà soát trong kỳ theo giờ trong ngày (giờ Việt Nam).
          </p>
        </div>
        {total > 0 && (
          <div className={styles.chartSummary}>
            <strong>
              {hourLabel(peak.hour)}–{hourLabel((peak.hour + 1) % 24)}
            </strong>
            <span>{count(peak.value)} lượt, cao nhất</span>
          </div>
        )}
      </div>
      {!total ? (
        <div className={styles.chartEmpty} data-size="sm">
          <p className="text-sm font-medium text-slate-600">
            Chưa có yêu cầu rà soát trong kỳ
          </p>
        </div>
      ) : (
        <div className="mt-5">
          <div className="flex h-40 items-end gap-[3px]">
            {hours.map((row) => (
              <div
                key={row.hour}
                role="img"
                aria-label={`${hourLabel(row.hour)}: ${count(row.value)} lượt`}
                title={`${hourLabel(row.hour)}: ${count(row.value)} lượt`}
                className="flex-1 rounded-t-[3px]"
                style={{
                  height: `${(row.value / max) * 100}%`,
                  minHeight: row.value ? 2 : 1,
                  background:
                    row.value === 0
                      ? "#e7ecf3"
                      : row.hour === peak.hour
                        ? BLUE
                        : "#9fbde6",
                }}
              />
            ))}
          </div>
          <div className="mt-2 flex gap-[3px] text-[10px] tabular-nums text-slate-400">
            {hours.map((row) => (
              <span key={row.hour} className="flex-1 text-center">
                {row.hour % 3 === 0 ? row.hour : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function PaymentPurposes({ slices }: { slices: InsightSlice[] }) {
  const total = slices.reduce((sum, row) => sum + row.value, 0);
  const max = Math.max(1, ...slices.map((row) => row.value));
  return (
    <section
      aria-label="Thanh toán theo loại"
      className={`${styles.panel} ${styles.chart}`}
    >
      <div className={styles.chartHeader}>
        <div className="min-w-0">
          <h3 className={styles.chartTitle}>Thanh toán theo loại</h3>
          <p className={styles.chartDescription}>
            Tiền đã nhận trong kỳ, chia theo nội dung khách hàng mua.
          </p>
        </div>
        {total > 0 && (
          <div className={styles.chartSummary}>
            <strong>{money(total)}</strong>
            <span>tổng trong kỳ</span>
          </div>
        )}
      </div>
      {!total ? (
        <div className={styles.chartEmpty} data-size="sm">
          <p className="text-sm font-medium text-slate-600">
            Chưa có thanh toán trong kỳ
          </p>
        </div>
      ) : (
        <ol className="mt-3 divide-y divide-slate-100">
          {slices.map((row) => {
            const kind = paymentPurposes[row.key] ?? {
              label: row.label ?? row.key,
              color: BLUE,
            };
            return (
              <li
                key={row.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3.5 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-xs font-medium text-slate-700">
                      {kind.label}
                    </p>
                    <span className="shrink-0 text-[11px] tabular-nums text-slate-400">
                      {count(row.count ?? 0)} giao dịch
                    </span>
                  </div>
                  <div
                    className={styles.rankTrack}
                    role="img"
                    aria-label={`${kind.label}: ${money(row.value)}`}
                    style={{ width: `${(row.value / max) * 100}%` }}
                  >
                    {row.value > 0 && (
                      <span style={{ flexGrow: 1, background: kind.color }} />
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <strong className="block text-sm font-semibold tabular-nums text-slate-800">
                    {money(row.value)}
                  </strong>
                  <span className="text-[10px] tabular-nums text-slate-400">
                    {share(row.value, total)}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function IngestionStatus({ slices }: { slices: InsightSlice[] }) {
  const total = slices.reduce((sum, row) => sum + row.value, 0);
  const visible = slices.filter((row) => row.value > 0);
  return (
    <section
      aria-label="Tình trạng nạp dữ liệu nguồn pháp lý"
      className={`${styles.panel} ${styles.chart}`}
    >
      <div className={styles.chartHeader}>
        <div className="min-w-0">
          <h3 className={styles.chartTitle}>Tình trạng nạp dữ liệu</h3>
          <p className={styles.chartDescription}>
            Trạng thái nạp hiện tại của mọi nguồn pháp lý; không đổi theo kỳ.
          </p>
        </div>
        {total > 0 && (
          <div className={styles.chartSummary}>
            <strong>{count(total)}</strong>
            <span>nguồn</span>
          </div>
        )}
      </div>
      {!total ? (
        <div className={styles.chartEmpty} data-size="sm">
          <p className="text-sm font-medium text-slate-600">
            Chưa có nguồn pháp lý
          </p>
        </div>
      ) : (
        <>
          <div
            role="img"
            aria-label={visible
              .map(
                (row) =>
                  `${ingestionStates[row.key]?.label ?? row.key}: ${row.value}`,
              )
              .join("; ")}
            className={`${styles.segmented} mt-5`}
          >
            {visible.map((row) => (
              <span
                key={row.key}
                title={`${ingestionStates[row.key]?.label ?? row.key}: ${row.value}`}
                style={{
                  flexGrow: row.value,
                  background: ingestionStates[row.key]?.color ?? BLUE,
                }}
              />
            ))}
          </div>
          <dl className="m-0 mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {slices.map((row) => (
              <div key={row.key} className={styles.distributionItem}>
                <dt className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  <span
                    aria-hidden="true"
                    className={styles.legendDot}
                    style={{
                      background: ingestionStates[row.key]?.color ?? BLUE,
                    }}
                  />
                  {ingestionStates[row.key]?.label ?? row.key}
                </dt>
                <dd className="m-0 mt-2 flex items-baseline gap-2">
                  <strong className="text-lg font-semibold tracking-tight text-slate-800">
                    {count(row.value)}
                  </strong>
                  <span className="text-xs tabular-nums text-slate-500">
                    {share(row.value, total)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
