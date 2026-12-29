import type { OperationalReport, ReportSeries } from "@/types/reports";
import { reportMoneyKeys, visibleReportColumns } from "./report-columns";
import { aiFeatureLabels } from "@/lib/admin/ai-usage-labels";
import {
  operationalReportFeatures,
  roleReportConfig,
} from "@/config/report-profiles";
import { formatCsvDate } from "./csv-format";
import {
  createExcelWorkbook,
  excelDate,
  excelFormats,
  excelMetric,
  missingMark,
  unknownValue,
  writeExcelMetadata,
  writeExcelNote,
  writeExcelSectionTitle,
  writeExcelTable,
} from "./excel-workbook";
import type { ExcelKind, ExportCell } from "./excel-workbook";
import {
  addExcelChart,
  excelCell,
  excelChartGrid,
  excelRange,
  excelSerial,
} from "./excel-charts";
import type { ExcelChart } from "./excel-charts";

// Same colours as the dashboard charts.
const colors = {
  uploads: "#2a78d6",
  completed: "#1baf7a",
  failed: "#eb6834",
  cancelled: "#94a3b8",
  aiCostVnd: "#eda100",
  analysis: "#2a78d6",
  chat: "#14b8a6",
  drafting: "#f59e0b",
  previous: "#bfd3ee",
} as Record<string, string>;

const granularityLabels = {
  day: { column: "Ngày", unit: "ngày" },
  week: { column: "Tuần bắt đầu", unit: "tuần" },
  month: { column: "Tháng", unit: "tháng" },
};

const numberOrNull = (value: ExportCell) =>
  typeof value === "number" ? value : null;

export function reportExcel(report: OperationalReport) {
  const features = operationalReportFeatures(report.role);
  const workbook = createExcelWorkbook(
    roleReportConfig[report.role].title,
    report.period.startDate,
    report.period.endDate,
    report.timezone,
  );
  writeExcelMetadata(workbook, {
    scope: report.scope.organizationId
      ? (report.organizations.find(
          (org) => org.id === report.scope.organizationId,
        )?.name ?? "Tổ chức của bạn")
      : "Toàn hệ thống",
    timezone: report.timezone,
    start: report.period.startDate,
    end: report.period.endDate,
    computedAt: report.computedAt,
    toExclusive: report.period.toExclusive,
  });
  type Metric = {
    key: string;
    label: string;
    value: number | null;
    format?: "percent" | "money" | "duration";
  };
  const metrics = (
    [
      {
        key: "uploads",
        label: "Hợp đồng tải lên",
        value: report.uploadedContracts,
      },
      {
        key: "completed",
        label: "Rà soát thành công",
        value: report.reviews.completed,
      },
      {
        key: "failed",
        label: "Rà soát thất bại",
        value: report.reviews.failed,
      },
      {
        key: "cancelled",
        label: "Lượt đã hủy",
        value: report.reviews.cancelled,
      },
      {
        key: "success",
        label: "Tỷ lệ thành công",
        value: report.reviews.successRate,
        format: "percent",
      },
      {
        key: "violations",
        label: "Tỷ lệ hợp đồng có vi phạm",
        value: report.issues.violationRate,
        format: "percent",
      },
      {
        key: "duration",
        label: "Thời gian xử lý trung bình",
        value: report.reviews.averageDurationMs,
        format: "duration",
      },
      {
        key: "units",
        label: "Đơn vị rà soát đã dùng",
        value: report.consumedUnits.analysis,
      },
      {
        key: "chat",
        label: "Lượt chat đã dùng",
        value: report.consumedUnits.chat,
      },
      {
        key: "drafting",
        label: "Lượt soạn AI đã dùng",
        value: report.consumedUnits.drafting,
      },
      ...(features.aiCost && report.aiCost
        ? [
            {
              key: "aiCost",
              label: "Chi phí AI ước tính",
              value: report.aiCost.costVnd,
              format: "money" as const,
            },
          ]
        : []),
    ] satisfies Metric[]
  ).filter((metric) => features.issues || metric.key !== "violations");

  // ---- Tổng quan: metadata, key figures and the charts.
  const summary = workbook.getWorksheet("Tổng quan")!;
  const metricsRow = 13;
  writeExcelSectionTitle(summary, metricsRow - 1, "Chỉ số chính");
  writeExcelTable(
    summary,
    "LawScanReportMetrics",
    metricsRow,
    [{ label: "Chỉ số" }, { label: "Giá trị", width: 22 }],
    metrics.map((metric) => [
      metric.label,
      excelMetric(metric.value, metric.format),
    ]),
  );
  metrics.forEach((metric, index) => {
    summary.getCell(metricsRow + 1 + index, 2).numFmt =
      excelFormats[metric.format ?? "count"];
  });

  // ---- Xu hướng: one row per time bucket, current period then comparison.
  const trend = workbook.getWorksheet("Xu hướng")!;
  const columns = visibleReportColumns(report);
  const granularity = granularityLabels[report.trend?.granularity ?? "day"];
  const dateKind: ExcelKind =
    report.trend?.granularity === "month" ? "month" : "date";
  const seriesRow = (value: ReportSeries | null | undefined): ExportCell[] => [
    value ? excelDate(value.date) : null,
    ...columns.map((column) =>
      value?.[column.key] ?? null,
    ),
    value?.averageDurationMs == null ? null : value.averageDurationMs / 1000,
  ];
  const buckets = report.trend?.buckets ?? [];
  // Older API responses only have a daily series of review outcomes.
  const currentRows: ExportCell[][] = report.trend
    ? buckets.map((bucket) => seriesRow(bucket.current))
    : report.daily.map((row) => [
        excelDate(row.date),
        ...columns.map((column) =>
          column.key === "completed"
            ? row.completed
            : column.key === "failed"
              ? row.failed
              : null,
        ),
        null,
      ]);
  const trendColumns = [
    { label: granularity.column, kind: dateKind, width: 16 },
    ...columns.map((column) => ({
      label: column.label,
      kind: (reportMoneyKeys.includes(column.key) ? "money" : "count") as ExcelKind,
      width: reportMoneyKeys.includes(column.key) ? 18 : 14,
    })),
    { label: "Thời gian xử lý TB", kind: "duration" as const, width: 18 },
  ];
  const trendStart = 5;
  const currentTitle = `Kỳ này · ${formatCsvDate(report.period.startDate)} – ${formatCsvDate(report.period.endDate)}`;
  writeExcelSectionTitle(trend, trendStart - 1, currentTitle);
  let trendNext = writeExcelTable(
    trend,
    "LawScanReportTrend",
    trendStart,
    trendColumns,
    currentRows,
  );
  const comparisonPeriod = report.comparison?.period;
  let previousStart = 0;
  let previousTitle = "";
  const previousRows = buckets.map((bucket) => seriesRow(bucket.previous));
  if (comparisonPeriod && report.trend) {
    writeExcelNote(trend, trendNext - 2, "Ô trống: chưa có dữ liệu trong nhóm thời gian này.");
    previousStart = trendNext + 1;
    previousTitle = `Kỳ so sánh · ${formatCsvDate(comparisonPeriod.startDate)} – ${formatCsvDate(comparisonPeriod.endDate)}`;
    writeExcelSectionTitle(trend, previousStart - 1, previousTitle);
    trendNext = writeExcelTable(
      trend,
      "LawScanReportTrendPrevious",
      previousStart,
      trendColumns,
      previousRows,
    );
  }
  writeExcelNote(trend, trendNext - 2, "Ô trống: chưa có dữ liệu trong nhóm thời gian này.");
  trend.views = [
    { state: "frozen", ySplit: trendStart, xSplit: 1, showGridLines: false },
  ];

  // ---- Chi tiết: issues, comparison with the previous period and workspaces.
  const details = workbook.getWorksheet("Chi tiết")!;
  const issueLabels = {
    withViolations: "Có vi phạm",
    withIssues: "Có vấn đề khác",
    noIssues: "Không phát hiện vấn đề",
  };
  const issuesStart = 5;
  if (features.issues)
    writeExcelSectionTitle(details, issuesStart - 1, "Kết quả rà soát hợp đồng");
  let next = features.issues
    ? writeExcelTable(
        details,
        "LawScanIssues",
        issuesStart,
        [
          { label: "Kết quả rà soát", width: 48 },
          { label: "Số hợp đồng", kind: "count" },
        ],
        Object.entries(issueLabels).map(([key, label]) => [
          label,
          report.issues[key as keyof typeof issueLabels],
        ]),
      )
    : 5;
  if (report.comparison?.period) {
    writeExcelSectionTitle(
      details,
      next,
      `So sánh với ${report.comparison.mode === "year" ? "cùng kỳ năm trước" : "kỳ trước"}`,
    );
    const comparisonStart = next + 5;
    details.getCell(next + 1, 1).value = "Từ ngày";
    details.getCell(next + 1, 2).value = excelDate(
      report.comparison.period.startDate,
    );
    details.getCell(next + 1, 2).numFmt = excelFormats.date;
    details.getCell(next + 2, 1).value = "Mốc kết thúc (không bao gồm)";
    details.getCell(next + 2, 2).value = excelDate(
      report.comparison.period.toExclusive,
      report.timezone,
    );
    details.getCell(next + 2, 2).numFmt = excelFormats.dateTime;
    for (const offset of [1, 2]) {
      details.getCell(next + offset, 1).font = { name: "Arial", size: 10, color: { argb: "FF64748B" } };
      details.getCell(next + offset, 1).alignment = { indent: 1 };
      details.getCell(next + offset, 2).font = { name: "Arial", size: 11, bold: true };
      details.getCell(next + offset, 2).alignment = { horizontal: "left" };
    }
    const compared = metrics.filter(
      (metric) => report.comparison?.changes[metric.key],
    );
    const dense = (value: ExportCell) => (value === unknownValue ? missingMark : value);
    next = writeExcelTable(
      details,
      "LawScanComparison",
      comparisonStart,
      [
        { label: "Chỉ số", width: 48 },
        { label: "Kỳ này", kind: "count" },
        { label: "Kỳ so sánh", kind: "count" },
        { label: "Chênh lệch", kind: "count" },
        { label: "Tăng / giảm", kind: "percent" },
        { label: "Trạng thái", width: 28 },
      ],
      compared.map((metric) => {
        const change = report.comparison!.changes[metric.key];
        return [
          metric.label,
          dense(excelMetric(change.current, metric.format)),
          dense(excelMetric(change.previous, metric.format)),
          dense(
            excelMetric(
              change.difference,
              change.unit === "percentage_points" ? undefined : metric.format,
            ),
          ),
          dense(excelMetric(change.changePercent, "percent")),
          {
            comparable: "Có thể so sánh",
            no_data: "Chưa có dữ liệu",
            no_baseline: "Không có mốc so sánh",
          }[change.status],
        ];
      }),
    );
    compared.forEach((metric, index) => {
      const row = details.getRow(comparisonStart + index + 1);
      const change = report.comparison!.changes[metric.key];
      row.getCell(2).numFmt = row.getCell(3).numFmt =
        excelFormats[metric.format ?? "count"];
      row.getCell(4).numFmt =
        change.unit === "percentage_points"
          ? excelFormats.points
          : excelFormats[metric.format ?? "count"];
      // Green when the metric moved the good way, red otherwise.
      const higherIsBetter = !["failed", "violations", "duration", "aiCost"].includes(metric.key);
      if (typeof change.difference === "number" && change.difference !== 0) {
        const good = change.difference > 0 === higherIsBetter;
        for (const position of [4, 5])
          row.getCell(position).font = {
            name: "Arial",
            size: 11,
            bold: true,
            color: { argb: good ? "FF15803D" : "FFB91C1C" },
          };
      }
    });
  }
  let aiStart = 0;
  const aiRows = features.aiCost && report.aiCost ? report.aiCost.features : [];
  if (aiRows.length) {
    aiStart = next + 1;
    writeExcelSectionTitle(details, aiStart - 1, "Chi phí AI theo tính năng (ước tính)");
    next = writeExcelTable(
      details,
      "LawScanAiCost",
      aiStart,
      [
        { label: "Tính năng", width: 48 },
        { label: "Lần gọi AI", kind: "count" },
        { label: "Token vào", kind: "count" },
        { label: "Token ra", kind: "count" },
        { label: "Chi phí (VND)", kind: "money" },
        { label: "Chi phí mỗi lượt (VND)", kind: "money", width: 28 },
      ],
      aiRows.map((row) => [
        aiFeatureLabels[row.feature],
        row.calls,
        row.inputTokens,
        row.outputTokens,
        row.costVnd,
        row.costPerUnitVnd,
      ]),
    );
    writeExcelNote(
      details,
      next - 2,
      `Ước tính từ token LawScan đếm được, mô hình ${report.aiCost!.model}, 1 USD = ${report.aiCost!.usdVndRate.toLocaleString("vi-VN")} đ. Chi phí mỗi lượt = chi phí ÷ lượt đã chốt trong kỳ; ô trống khi tính năng không bán theo lượt hoặc chưa có lượt.`,
    );
  }
  let usageStart = 0;
  const usageRows = report.usage;
  if (features.workspaceRanking) {
    usageStart = next + 1;
    writeExcelSectionTitle(details, usageStart - 1, "Mức sử dụng theo không gian");
    writeExcelTable(
      details,
      "LawScanWorkspaceUsage",
      usageStart,
      [
        { label: "Không gian", width: 48 },
        { label: "Thành công", kind: "count" },
        { label: "Thất bại", kind: "count" },
        { label: "Tổng lượt rà soát", kind: "count" },
      ],
      usageRows.map((row) => [row.name, row.completed, row.failed, row.total]),
      { filter: usageRows.length > 10 },
    );
  }

  // ---- Charts. They read the cells above, so editing a number updates them.
  const charts: Omit<ExcelChart, "anchor" | "sheet">[] = [];
  const firstRow = trendStart + 1;
  const lastRow = trendStart + currentRows.length;
  const trendColumn = (key: string) =>
    columns.findIndex((column) => column.key === key) + 2;
  const categories = {
    ref: excelRange("Xu hướng", 1, firstRow, lastRow),
    cache: currentRows.map((row) =>
      row[0] instanceof Date ? excelSerial(row[0]) : null,
    ),
    numFmt: dateKind === "month" ? "mm/yyyy" : "dd/mm",
  };
  const trendSeries = (key: string, rows = currentRows, start = trendStart) => {
    const column = trendColumn(key);
    return {
      name: columns[column - 2].label,
      nameRef: excelCell("Xu hướng", column, start),
      ref: excelRange("Xu hướng", column, start + 1, start + rows.length),
      cache: rows.map((row) => numberOrNull(row[column - 1])),
      color: colors[key],
    };
  };
  if (currentRows.length) {
    charts.push({
      type: "line",
      title: `Tải lên và rà soát theo ${granularity.unit}`,
      categories,
      series: ["uploads", "completed", "failed"]
        .filter((key) => trendColumn(key) > 1)
        .map((key) => trendSeries(key)),
    });
  }
  const outcomeKeys = ["completed", "failed", "cancelled"];
  const outcomeIndex = metrics.findIndex((metric) => metric.key === "completed");
  if (
    outcomeIndex >= 0 &&
    outcomeKeys.every((key, offset) => metrics[outcomeIndex + offset]?.key === key)
  ) {
    const first = metricsRow + 1 + outcomeIndex;
    charts.push({
      type: "doughnut",
      title: "Kết quả các lượt rà soát",
      categories: {
        ref: excelRange("Tổng quan", 1, first, first + 2),
        cache: ["Rà soát thành công", "Rà soát thất bại", "Lượt đã hủy"],
      },
      series: [
        {
          name: "Lượt rà soát",
          ref: excelRange("Tổng quan", 2, first, first + 2),
          cache: outcomeKeys.map((_, offset) => metrics[outcomeIndex + offset].value),
          color: colors.completed,
        },
      ],
      pointColors: outcomeKeys.map((key) => colors[key]),
    });
  }
  if (currentRows.length && report.trend) {
    charts.push({
      type: "stackedColumn",
      title: `Lượt sử dụng AI theo ${granularity.unit}`,
      categories,
      series: ["analysis", "chat", "drafting"].map((key) => trendSeries(key)),
    });
    if (previousStart)
      charts.push({
        type: "column",
        title: "Hợp đồng tải lên: kỳ này và kỳ so sánh",
        categories,
        series: [
          {
            ...trendSeries("uploads"),
            name: currentTitle,
            nameRef: excelCell("Xu hướng", 1, trendStart - 1),
          },
          {
            ...trendSeries("uploads", previousRows, previousStart),
            name: previousTitle,
            nameRef: excelCell("Xu hướng", 1, previousStart - 1),
            color: colors.previous,
          },
        ],
      });
    if (trendColumn("aiCostVnd") > 1)
      charts.push({
        type: "column",
        title: `Chi phí AI ước tính theo ${granularity.unit} (VND)`,
        categories,
        series: [trendSeries("aiCostVnd")],
        valueFormat: "#,##0",
      });
  }
  const summarySlot = excelChartGrid(summary, { col: 2, row: 4 });
  charts.forEach((chart, index) =>
    addExcelChart(workbook, { ...chart, sheet: "Tổng quan", anchor: summarySlot(index) }),
  );

  const detailCharts: Omit<ExcelChart, "anchor" | "sheet">[] = [];
  if (features.issues)
    detailCharts.push({
      type: "doughnut",
      title: "Kết quả rà soát hợp đồng",
      categories: {
        ref: excelRange("Chi tiết", 1, issuesStart + 1, issuesStart + 3),
        cache: Object.values(issueLabels),
      },
      series: [
        {
          name: "Số hợp đồng",
          ref: excelRange("Chi tiết", 2, issuesStart + 1, issuesStart + 3),
          cache: Object.keys(issueLabels).map(
            (key) => report.issues[key as keyof typeof issueLabels],
          ),
          color: colors.failed,
        },
      ],
      pointColors: ["#dc2626", "#f59e0b", "#1baf7a"],
    });
  if (usageStart && usageRows.length) {
    const top = usageRows.slice(0, 10);
    const range = (column: number) =>
      excelRange("Chi tiết", column, usageStart + 1, usageStart + top.length);
    detailCharts.push({
      type: "stackedBar",
      title: `Lượt rà soát theo không gian${usageRows.length > 10 ? " (10 cao nhất)" : ""}`,
      categories: { ref: range(1), cache: top.map((row) => row.name) },
      series: [
        { name: "Thành công", nameRef: excelCell("Chi tiết", 2, usageStart), ref: range(2), cache: top.map((row) => row.completed), color: colors.completed },
        { name: "Thất bại", nameRef: excelCell("Chi tiết", 3, usageStart), ref: range(3), cache: top.map((row) => row.failed), color: colors.failed },
      ],
    });
  }
  const detailSlot = excelChartGrid(details, { col: 6, row: 3 }, { perRow: 1, cols: 8 });
  detailCharts.forEach((chart, index) =>
    addExcelChart(workbook, { ...chart, sheet: "Chi tiết", anchor: detailSlot(index) }),
  );
  return workbook;
}
