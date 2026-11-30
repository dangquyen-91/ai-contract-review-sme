import { Hash, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { RecentContractList } from "@/components/contract/recent-contract-list";
import type { DashboardData } from "@/types/dashboard";
import { RoleInsights } from "./role-insights";
import { AccountAllowance } from "./account-allowance";
import { metricDisplay } from "@/config/metric-display";
import styles from "@/styles/review/review-design.module.css";

export function OwnerOverview({
  data,
  onUpload,
  onMembers,
}: {
  data: DashboardData;
  onUpload: () => void;
  onMembers: () => void;
}) {
  const currentMetrics = [
    { id: "uploads", label: "Tổng hợp đồng", value: data.totalContracts },
    { id: "processing", label: "Đang xử lý", value: data.stats.processing },
    { id: "violations", label: "Hợp đồng có vi phạm", value: data.stats.withViolations },
    { id: "success", label: "Đã rà soát", value: data.stats.reviewed },
  ];
  return (
    <div className={`${styles.scope} grid min-w-0 gap-7`}>
      <header className="flex flex-wrap items-center justify-between gap-5">
        <div>
          <p className="mb-2 text-xs font-medium text-[#73766f]">
            {data.organization.name}
          </p>
          <h1 className="text-[1.75rem] font-semibold leading-tight tracking-[-0.045em] sm:text-[2rem]">
            Tổng quan tổ chức
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Theo dõi hợp đồng, tình trạng rà soát và những rủi ro cần ưu tiên xử
            lý.
          </p>
        </div>
        <Button onClick={onUpload}>
          Tải hợp đồng mới <Icon name="arrow" />
        </Button>
      </header>
      <dl
        className={styles.metricStrip}
        aria-label="Chỉ số hợp đồng hiện tại"
      >
        {currentMetrics.map((metric) => {
          const display = metricDisplay[metric.id];
          return (
            <div key={metric.label} className={styles.metric}>
              <dt className={styles.metricLabel}>{metric.label}</dt>
              <dd className={`${styles.metricValue} ${metric.value > 0 ? display.accent : "text-[#93988e]"}`}>
                {metric.value.toLocaleString("vi-VN")}
              </dd>
              <dd className={styles.metricCaption}>
                <span aria-hidden="true" className={`mr-1.5 inline-block size-1.5 rounded-full ${metric.value > 0 ? display.marker : "bg-[#d5d9cf]"}`} />
                Toàn tổ chức · Hiện tại
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="grid min-w-0 items-stretch gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,0.8fr)]">
        <RecentContractList contracts={data.contracts.slice(0, 5)} onUpload={onUpload} className="h-full" />
        <aside className="flex flex-col rounded-[14px] border border-[#e4e8ef] bg-white shadow-[0_22px_50px_-48px_rgb(23_45_78_/_0.7)]">
          <div className="flex items-center gap-3 border-b border-[#e4e8ef] px-5 py-4">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-blue-600">
              <Icon name="building" className="size-[18px]" />
            </span>
            <div className="min-w-0">
              <h2 className="m-0 text-ui-card font-semibold">Thông tin tổ chức</h2>
              <p className="m-0 mt-0.5 truncate text-ui-meta text-muted-foreground" title={data.organization.name}>{data.organization.name}</p>
            </div>
          </div>
          <dl className="m-0 grid gap-4 px-5 py-4 text-sm">
            <div className="flex gap-3">
              <Hash aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-slate-400" />
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Mã số thuế</dt>
                <dd className="m-0 mt-1 break-words font-medium tabular-nums">
                  {data.organization.taxCode ?? <span className="font-normal text-slate-400">Chưa cập nhật</span>}
                </dd>
              </div>
            </div>
            <div className="flex gap-3">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-slate-400" />
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Địa chỉ</dt>
                <dd className="m-0 mt-1 break-words leading-6">
                  {data.organization.address ?? <span className="text-slate-400">Chưa cập nhật</span>}
                </dd>
              </div>
            </div>
          </dl>
          <div className="mt-auto px-5 pb-5">
            <Button className="w-full" variant="outline" onClick={onMembers}>
              <Users aria-hidden="true" /> Thành viên & lời mời
            </Button>
          </div>
        </aside>
      </div>
      <RoleInsights role="owner" scopeId={data.organization.id} />
      <AccountAllowance accountId={data.organization.id} />
    </div>
  );
}
