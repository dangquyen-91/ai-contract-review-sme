import { dashboardInsightConfig } from "@/config/dashboard-insights";
import { permissions } from "@/config/permissions";
import { roleReportConfig } from "@/config/report-profiles";
import type { DashboardInsights } from "@/types/dashboard-insights";
import { insightLabel } from "./insight-format";
import {
  createExcelWorkbook,
  excelDate,
  excelFormats,
  excelMetric,
  writeExcelMetadata,
  writeExcelNote,
  writeExcelSectionTitle,
  writeExcelTable,
} from "./excel-workbook";
import type { ExportCell } from "./excel-workbook";
import {
  addExcelChart,
  excelCell,
  excelChartGrid,
  excelRange,
  excelSerial,
} from "./excel-charts";

export function insightExcel(data: DashboardInsights) {
  if (!permissions.reportExport(data.role))
    throw new Error("Vai trò này không có quyền xuất báo cáo.");
  const config = dashboardInsightConfig[data.role];
  const workbook = createExcelWorkbook(
    roleReportConfig[data.role].title,
    data.period.startDate,
    data.period.endDate,
    data.timezone,
  );
  writeExcelMetadata(workbook, {
    scope: {
      system: "Toàn hệ thống",
      organization: "Tổ chức",
      personal: "Cá nhân",
      expert: "Công việc chuyên gia",
    }[data.scope.type],
    timezone: data.timezone,
    start: data.period.startDate,
    end: data.period.endDate,
    computedAt: data.computedAt,
    toExclusive: data.period.toExclusive,
  });
  const summary = workbook.getWorksheet("Tổng quan")!;
  const metrics = [
    ...config.metrics,
    ...(data.role === "user"
      ? [
          { key: "analysisUnits", label: "Lượt hạn mức rà soát" },
          { key: "chatUnits", label: "Lượt hạn mức chat" },
          { key: "draftingUnits", label: "Lượt hạn mức soạn hợp đồng" },
        ]
      : []),
  ];
  writeExcelSectionTitle(summary, 12, "Chỉ số chính");
  writeExcelTable(
    summary,
    "LawScanMetrics",
    13,
    [
      { label: "Chỉ số" },
      { label: "Giá trị", width: 22 },
      { label: "Phạm vi thời gian", width: 20 },
    ],
    metrics.map((metric) => [
      metric.label,
      excelMetric(
        data.metrics[metric.key] ?? (metric.key.endsWith("Units") ? 0 : null),
        "format" in metric ? metric.format : undefined,
      ),
      "current" in metric && metric.current ? "Hiện tại" : "Trong kỳ",
    ]),
  );
  metrics.forEach((metric, index) => {
    const format = "format" in metric ? metric.format : undefined;
    summary.getCell(index + 14, 2).numFmt = format
      ? excelFormats[format]
      : excelFormats.count;
  });
  const trend = workbook.getWorksheet("Xu hướng")!;
  const monthly = data.trend[0]?.date.length === 7;
  const trendRows: ExportCell[][] = data.trend.map((row) => [
    excelDate(row.date),
    ...config.series.map((series) =>
      typeof row[series.key] === "number" ? (row[series.key] as number) : null,
    ),
  ]);
  writeExcelSectionTitle(trend, 4, monthly ? "Theo tháng" : "Theo ngày");
  const trendNext = writeExcelTable(
    trend,
    "LawScanTrend",
    5,
    [
      {
        label: "Ngày / nhóm",
        kind: monthly ? "month" : "date",
        width: 16,
      },
      ...config.series.map((series) => ({
        label: series.label,
        kind: "count" as const,
        width: 22,
      })),
    ],
    trendRows,
  );
  writeExcelNote(
    trend,
    trendNext - 2,
    [config.trendNote, "Ô trống: chưa có dữ liệu."].filter(Boolean).join(" "),
  );
  trend.views = [
    { state: "frozen", ySplit: 5, xSplit: 1, showGridLines: false },
  ];
  const details = workbook.getWorksheet("Chi tiết")!;
  writeExcelSectionTitle(details, 4, config.distributionTitle);
  const rows: ExportCell[][] = data.distribution.map((row) => [
    insightLabel(config.labels, row),
    row.value,
  ]);
  const next = writeExcelTable(
    details,
    "LawScanDistribution",
    6,
    [
      { label: config.distributionTitle, width: 54 },
      { label: "Số lượng", kind: "count" },
    ],
    rows,
  );
  writeExcelNote(details, next - 2, config.distributionNote);

  // Charts read the cells of the tables above.
  const slot = excelChartGrid(summary, { col: 3, row: 4 });
  let position = 0;
  if (trendRows.length && config.series.length)
    addExcelChart(workbook, {
      sheet: "Tổng quan",
      type: "line",
      title: monthly ? "Xu hướng theo tháng" : "Xu hướng theo ngày",
      categories: {
        ref: excelRange("Xu hướng", 1, 6, 5 + trendRows.length),
        cache: trendRows.map((row) =>
          row[0] instanceof Date ? excelSerial(row[0]) : null,
        ),
        numFmt: monthly ? "mm/yyyy" : "dd/mm",
      },
      series: config.series.map((series, index) => ({
        name: series.label,
        nameRef: excelCell("Xu hướng", index + 2, 5),
        ref: excelRange("Xu hướng", index + 2, 6, 5 + trendRows.length),
        cache: trendRows.map((row) => {
          const value = row[index + 1];
          return typeof value === "number" ? value : null;
        }),
        color: series.color,
      })),
      anchor: slot(position++),
    });
  if (rows.length)
    addExcelChart(workbook, {
      sheet: "Tổng quan",
      type: "bar",
      title: config.distributionTitle,
      categories: {
        ref: excelRange("Chi tiết", 1, 7, 6 + rows.length),
        cache: rows.map((row) => String(row[0])),
      },
      series: [
        {
          name: "Số lượng",
          nameRef: excelCell("Chi tiết", 2, 6),
          ref: excelRange("Chi tiết", 2, 7, 6 + rows.length),
          cache: data.distribution.map((row) => row.value),
          color: "#2a78d6",
        },
      ],
      dataLabels: true,
      anchor: slot(position++),
    });
  return workbook;
}
