"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { businessTypeLabels, contractTypeLabels } from "@/config/contract-display";
import { routes } from "@/config/routes";
import { useContractReport } from "@/hooks/reports/use-contract-report";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { ContractReport } from "@/types/contract-report";
import type { ApprovalStatus, IssuePerson } from "@/types/issues";

const approvalLabels: Record<ApprovalStatus, string> = {
  none: "Chưa gửi duyệt",
  submitted: "Đang chờ duyệt",
  approved: "Đã duyệt nội bộ",
  rejected: "Bị từ chối",
  withdrawn: "Đã rút lại",
  outdated: "Hết hiệu lực",
};

const approvalOrder: ApprovalStatus[] = ["submitted", "approved", "rejected", "withdrawn", "outdated", "none"];

function typeLabel(code: string | null) {
  if (!code) return "Chưa phân loại";
  return contractTypeLabels[code] ?? code;
}

function personName(person: IssuePerson) {
  return person?.name ?? "Thành viên đã rời tổ chức";
}

function percent(value: number | null) {
  return value === null ? "—" : `${value.toLocaleString("vi-VN")}%`;
}

function Card({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-[14px] border border-[#e4e8ef] bg-white p-5 shadow-[0_22px_50px_-48px_rgb(23_45_78_/_0.7)]">
      <div className="space-y-0.5">
        <h3 className="m-0 text-ui-card font-semibold">{title}</h3>
        {description && <p className="m-0 text-ui-meta text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border border-[#e4e8ef] bg-white px-4 py-3">
      <p className="m-0 text-ui-meta text-muted-foreground">{label}</p>
      <p className="m-0 text-[22px] font-semibold tabular-nums leading-8">{value}</p>
      {hint && <p className="m-0 text-ui-caption text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="m-0 rounded-lg border border-dashed border-[#cfd9e8] px-4 py-5 text-center text-ui-meta text-muted-foreground">{children}</p>;
}

function ContractLink({ id, title }: { id: string; title: string }) {
  return <Link href={routes.contract(id)} className="font-semibold text-primary hover:underline [overflow-wrap:anywhere]">{title}</Link>;
}

function Overview({ report }: { report: ContractReport }) {
  const { overview } = report;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Hợp đồng" value={overview.contracts} hint={`${overview.reviewed} hợp đồng có kết quả rà soát theo tiêu chí`} />
        <Stat label="Vấn đề đang mở" value={overview.openIssues} hint="Ở phiên bản hiện tại của mỗi hợp đồng" />
        <Stat label="Chưa có quyết định" value={overview.undecided} />
        <Stat label="Đề nghị sửa đổi / Chấp nhận rủi ro" value={`${overview.requestChange} / ${overview.acceptRisk}`} />
      </div>
      <div className="flex flex-wrap gap-2" aria-label="Trạng thái duyệt nội bộ">
        {approvalOrder.map((status) => (
          <Badge key={status} variant={status === "approved" ? "success" : status === "submitted" ? "info" : status === "rejected" ? "danger" : "neutral"}>
            {approvalLabels[status]}: <span className="tabular-nums">{overview.approval[status] ?? 0}</span>
          </Badge>
        ))}
      </div>
    </div>
  );
}

function PendingApprovals({ report }: { report: ContractReport }) {
  return (
    <Card title={`Hợp đồng đang chờ duyệt (${report.pendingApprovals.length})`} description="Sắp xếp theo thời gian chờ, lâu nhất trước.">
      {report.pendingApprovals.length ? (
        <ul className="m-0 list-none divide-y divide-[#eef1f5] p-0">
          {report.pendingApprovals.map((item) => (
            <li key={item.contractId} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-ui-meta">
              <div className="min-w-0 space-y-0.5">
                <ContractLink id={item.contractId} title={item.title} />
                <p className="m-0 text-muted-foreground">{typeLabel(item.contractType)} · Phiên bản {item.versionNumber} · Gửi bởi {personName(item.submittedBy)} lúc {formatVietnamDateTime(item.submittedAt)}</p>
              </div>
              {item.waitingDays !== null && <Badge variant={item.waitingDays >= 3 ? "warning" : "neutral"}>Chờ {item.waitingDays} ngày</Badge>}
            </li>
          ))}
        </ul>
      ) : <Empty>Không có hợp đồng nào đang chờ duyệt.</Empty>}
    </Card>
  );
}

function AcceptedRisks({ report }: { report: ContractReport }) {
  const { acceptedRisks } = report;
  return (
    <Card title={`Rủi ro đã chấp nhận (${acceptedRisks.total})`} description="Các vấn đề được chấp nhận rủi ro trong những hợp đồng đang có lượt duyệt nội bộ còn hiệu lực.">
      {acceptedRisks.total ? (
        <>
          {acceptedRisks.byCriterion.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {acceptedRisks.byCriterion.slice(0, 8).map((entry) => (
                <Badge key={`${entry.source}:${entry.code}`} variant="outline">{entry.code} · {entry.contracts} hợp đồng</Badge>
              ))}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-ui-meta">
              <thead>
                <tr className="border-b border-[#e4e8ef] text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Hợp đồng</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Tiêu chí</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Lý do chấp nhận</th>
                  <th scope="col" className="py-2 font-medium">Người quyết định / duyệt</th>
                </tr>
              </thead>
              <tbody>
                {acceptedRisks.items.map((item) => (
                  <tr key={`${item.contractId}:${item.source}:${item.code}`} className="border-b border-[#eef1f5] align-top last:border-b-0">
                    <td className="py-2 pr-3">
                      <ContractLink id={item.contractId} title={item.title} />
                      <p className="m-0 text-muted-foreground">Phiên bản {item.versionNumber}</p>
                    </td>
                    <td className="py-2 pr-3"><span className="font-semibold">{item.code}</span> · {item.criterion}</td>
                    <td className="py-2 pr-3 whitespace-pre-line">{item.reason ?? "—"}</td>
                    <td className="py-2">
                      {personName(item.decidedBy)}
                      <p className="m-0 text-muted-foreground">Duyệt: {personName(item.approvedBy)} · {formatVietnamDateTime(item.approvedAt)}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : <Empty>Chưa có rủi ro nào được chấp nhận trong hợp đồng đã duyệt nội bộ.</Empty>}
    </Card>
  );
}

function TopFailed({ report }: { report: ContractReport }) {
  return (
    <Card title="Tiêu chí không đạt nhiều nhất" description="Tính trên lượt rà soát mới nhất của phiên bản hiện tại, theo từng loại hợp đồng.">
      {report.topFailed.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {report.topFailed.map((group) => (
            <div key={group.contractType} className="space-y-2">
              <p className="m-0 text-ui font-semibold">{typeLabel(group.contractType)} <span className="text-ui-meta font-normal text-muted-foreground">· {group.reviewedContracts} hợp đồng</span></p>
              {group.criteria.length ? (
                <ol className="m-0 list-none space-y-1.5 p-0">
                  {group.criteria.map((item) => (
                    <li key={`${item.source}:${item.code}`} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-ui-meta">
                        <span className="min-w-0 [overflow-wrap:anywhere]"><span className="font-semibold">{item.code}</span> · {item.title}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">{item.failedContracts} · {percent(item.failedRate)}</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                        <div className="h-full rounded-full bg-rose-400" style={{ width: `${Math.min(100, item.failedRate ?? 0)}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              ) : <p className="m-0 text-ui-meta text-muted-foreground">Không có tiêu chí nào không đạt.</p>}
            </div>
          ))}
        </div>
      ) : <Empty>Chưa có hợp đồng nào có kết quả rà soát theo tiêu chí.</Empty>}
    </Card>
  );
}

function Negotiation({ report }: { report: ContractReport }) {
  const { negotiation } = report;
  return (
    <Card title="Kết quả đàm phán qua các phiên bản" description="So sánh phiên bản rà soát đầu tiên với phiên bản rà soát mới nhất của mỗi hợp đồng có từ hai phiên bản đã rà soát.">
      {negotiation.contracts ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Tỷ lệ khắc phục" value={percent(negotiation.resolvedRate)} hint="Đã khắc phục ÷ (đã khắc phục + còn tồn tại)" />
            <Stat label="Đã khắc phục" value={negotiation.resolved} />
            <Stat label="Còn tồn tại" value={negotiation.remaining} />
            <Stat label="Phát sinh mới" value={negotiation.new} />
          </div>
          {negotiation.resolvedWithoutClauseChange > 0 && (
            <p className="m-0 text-ui-meta text-amber-800">
              {negotiation.resolvedWithoutClauseChange} tiêu chí chuyển sang đạt dù điều khoản không đổi, có thể do AI đánh giá khác giữa hai lượt. Các tiêu chí này không được tính là đã khắc phục.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left text-ui-meta">
              <thead>
                <tr className="border-b border-[#e4e8ef] text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Hợp đồng</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Phiên bản</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Khắc phục</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Còn tồn tại</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Mới</th>
                  <th scope="col" className="py-2 text-right font-medium">Tỷ lệ</th>
                </tr>
              </thead>
              <tbody>
                {negotiation.items.map((item) => (
                  <tr key={item.contractId} className="border-b border-[#eef1f5] last:border-b-0">
                    <td className="py-2 pr-3">
                      <ContractLink id={item.contractId} title={item.title} />
                      {!item.sameBasis && <p className="m-0 text-ui-caption text-amber-800">Hai lượt rà soát dùng khác bộ tiêu chí</p>}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">{item.fromVersionNumber} → {item.toVersionNumber}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{item.resolved}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{item.remaining}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{item.new}</td>
                    <td className="py-2 text-right tabular-nums">{percent(item.resolvedRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {negotiation.byCriterion.length > 0 && (
            <details className="rounded-lg border border-[#eef1f5]">
              <summary className="cursor-pointer px-3 py-2 text-ui-meta font-semibold">Theo tiêu chí ({negotiation.byCriterion.length})</summary>
              <ul className="m-0 list-none divide-y divide-[#eef1f5] border-t border-[#eef1f5] p-0">
                {negotiation.byCriterion.map((entry) => (
                  <li key={`${entry.source}:${entry.code}`} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 text-ui-meta">
                    <span className="min-w-0 [overflow-wrap:anywhere]"><span className="font-semibold">{entry.code}</span> · {entry.title}</span>
                    <span className="tabular-nums text-muted-foreground">Khắc phục {entry.resolved} · Còn {entry.remaining} · {percent(entry.resolvedRate)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : <Empty>Chưa có hợp đồng nào có từ hai phiên bản đã rà soát.</Empty>}
    </Card>
  );
}

export function ContractManagementReport() {
  const selectId = useId();
  const [contractType, setContractType] = useState("");
  const query = useContractReport(contractType || undefined);
  const report = query.data;

  return (
    <section aria-labelledby="contract-report-heading" aria-busy={query.isFetching} className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-0.5">
          <h2 id="contract-report-heading" className="m-0 text-ui-section font-semibold">Quản lý hợp đồng</h2>
          <p className="m-0 text-ui-meta text-muted-foreground">Tình trạng xử lý vấn đề, duyệt nội bộ và đàm phán của các hợp đồng trong tổ chức, tính đến hiện tại.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label htmlFor={selectId} className="text-ui-meta font-medium">Loại hợp đồng</label>
            <NativeSelect id={selectId} value={contractType} onChange={(event) => setContractType(event.target.value)}>
              <option value="">Tất cả loại</option>
              {Object.entries(businessTypeLabels).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </NativeSelect>
          </div>
          <Button variant="outline" size="sm" loading={query.isFetching} onClick={() => void query.refetch()}>Làm mới</Button>
        </div>
      </div>
      {query.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          {query.error.message}
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Thử lại</Button>
        </div>
      ) : !report ? (
        <div role="status" aria-label="Đang tính báo cáo quản lý hợp đồng" className="h-64 animate-pulse rounded-[14px] bg-slate-100 motion-reduce:animate-none" />
      ) : (
        <div className="space-y-4">
          <Overview report={report} />
          <div className="grid gap-4 xl:grid-cols-2">
            <PendingApprovals report={report} />
            <TopFailed report={report} />
          </div>
          <AcceptedRisks report={report} />
          <Negotiation report={report} />
          <p className="m-0 text-right text-ui-caption text-muted-foreground">Cập nhật {formatVietnamDateTime(report.generatedAt)}</p>
        </div>
      )}
    </section>
  );
}
