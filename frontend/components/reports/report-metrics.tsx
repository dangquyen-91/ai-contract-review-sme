import type { ReactElement } from "react";
import type { OperationalReport } from "@/types/reports";
import { ReportChange } from "./report-change";
import { operationalReportFeatures } from "@/config/report-profiles";
import {
  FileText,
  CircleCheck,
  ShieldAlert,
  Timer,
  Sparkles,
  Coins,
} from "lucide-react";
import { StatCard, StatGrid, type StatTone } from "@/components/ui/stat-card";
import {
  formatReportDuration,
  formatReportPercent,
} from "@/lib/reports/report-format";

type ReportMetric = {
  id: string;
  icon: typeof FileText;
  tone: StatTone;
  label: string;
  value: string;
  detail: string;
  formula: string;
};

export function ReportMetrics({
  report,
  extra = [],
}: {
  report: OperationalReport;
  /** More `StatCard`s for the same row, such as the owner's issue figures. */
  extra?: ReactElement[];
}) {
  const features = operationalReportFeatures(report.role);
  const metrics: ReportMetric[] = [
    {
      id: "uploads",
      icon: FileText,
      tone: "blue",
      label: "Hợp đồng tải lên",
      value: report.uploadedContracts.toLocaleString("vi-VN"),
      detail: "Hợp đồng mới được tạo trong kỳ",
      formula: "Đếm hợp đồng theo ngày tạo; mỗi hợp đồng tính một lần.",
    },
    {
      id: "success",
      icon: CircleCheck,
      tone: "emerald",
      label: "Rà soát thành công",
      value: formatReportPercent(report.reviews.successRate),
      detail: `${report.reviews.completed} thành công / ${report.reviews.finished} lượt đã kết thúc`,
      formula:
        "Thành công ÷ (Thành công + Thất bại) × 100%. Không tính lượt đang chạy, đang chờ hoặc đã hủy.",
    },
    {
      id: "violations",
      icon: ShieldAlert,
      tone: "red",
      label: "Tỷ lệ hợp đồng có vi phạm",
      value: formatReportPercent(report.issues.violationRate),
      detail: `${report.issues.withViolations} / ${report.issues.checkedContracts} hợp đồng có kết quả`,
      formula:
        "Hợp đồng có vi phạm ÷ hợp đồng có dữ liệu phân loại vấn đề × 100%. Mỗi hợp đồng lấy lượt rà soát thành công mới nhất có dữ liệu này trong kỳ.",
    },
    {
      id: "duration",
      icon: Timer,
      tone: "slate",
      label: "Xử lý trung bình",
      value: formatReportDuration(report.reviews.averageDurationMs),
      detail: `${report.reviews.timedReviews} lượt có mốc thời gian hợp lệ`,
      formula:
        "Tổng (thời điểm kết thúc − bắt đầu) ÷ số lượt thành công có thời gian hợp lệ. Không cộng thời gian chờ hàng đợi.",
    },
    {
      id: "units",
      icon: Sparkles,
      tone: "blue",
      label: "Lượt rà soát đã dùng",
      value: report.consumedUnits.analysis.toLocaleString("vi-VN"),
      detail: "1 lượt / 5 trang; làm tròn lên mỗi yêu cầu",
      formula:
        "Tổng đơn vị đã chốt thành công trong sổ hạn mức. File 6 trang tính 2 lượt; yêu cầu thất bại không tính lượt đã dùng.",
    },
    ...(features.aiCost && report.aiCost
      ? [
          {
            id: "aiCost",
            icon: Coins,
            tone: "amber" as const,
            label: "Chi phí AI ước tính",
            value: report.aiCost.costVnd.toLocaleString("vi-VN") + " đ",
            detail: `${report.aiCost.calls.toLocaleString("vi-VN")} lần gọi AI · mô hình ${report.aiCost.model}`,
            formula: `Tổng token LawScan đếm được × đơn giá của mô hình tại ngày gọi, quy đổi 1 USD = ${report.aiCost.usdVndRate.toLocaleString("vi-VN")} đ. Gồm cả lần gọi thất bại và việc nạp kho luật; tính trọn ngày nên kỳ đang diễn ra có thể gồm cả phần còn lại của hôm nay. Đây là số ước tính, không phải hóa đơn của Google.`,
          },
        ]
      : []),
  ];
  const showComparison = report.comparison?.mode !== "none";

  return (
    <StatGrid label="Chỉ số báo cáo">
      {metrics
        .filter((metric) => features.issues || metric.id !== "violations")
        .map((metric) => (
          <StatCard
            key={metric.id}
            dataAttributes={{ "data-report-metric": metric.id }}
            label={metric.label}
            value={metric.value}
            hint={metric.detail}
            icon={metric.icon}
            tone={metric.tone}
          >
            {showComparison && (
              <ReportChange change={report.comparison?.changes[metric.id]} />
            )}
            <details className="mt-3 border-t border-border pt-3">
              <summary className="w-fit cursor-pointer hover:text-primary">
                Cách tính
              </summary>
              <p className="mt-2 leading-5">{metric.formula}</p>
            </details>
          </StatCard>
        ))}
      {extra}
    </StatGrid>
  );
}
