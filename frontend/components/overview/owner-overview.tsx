import { Building2, CircleCheck, FileUp, Hash, Loader, MapPin, ShieldAlert, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { StatCard, StatGrid, type StatTone } from "@/components/ui/stat-card";
import { RecentContractList } from "@/components/contract/recent-contract-list";
import type { DashboardData } from "@/types/dashboard";
import { VerificationNotice } from "@/components/organizations/verification-notice";
import { RoleInsights } from "./role-insights";
import { AccountAllowance } from "./account-allowance";

type CurrentMetric = { id: string; label: string; value: number; icon: LucideIcon; tone: StatTone };

function OrganizationCard({ data, onMembers }: { data: DashboardData; onMembers: () => void }) {
  const { organization } = data;
  return (
    <section aria-labelledby="organization-heading" className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700">
          <Building2 className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <h2 id="organization-heading" className="m-0 text-base font-semibold">Thông tin tổ chức</h2>
          <p className="m-0 truncate text-xs text-muted-foreground" title={organization.name}>{organization.name}</p>
        </div>
      </div>
      <dl className="m-0 mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="flex gap-3">
          <Hash aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Mã số thuế</dt>
            <dd className="m-0 mt-0.5 break-words font-medium tabular-nums">
              {organization.taxCode ?? <span className="font-normal text-muted-foreground">Chưa cập nhật</span>}
            </dd>
          </div>
        </div>
        <div className="flex gap-3">
          <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">Địa chỉ</dt>
            <dd className="m-0 mt-0.5 break-words leading-6">
              {organization.address ?? <span className="text-muted-foreground">Chưa cập nhật</span>}
            </dd>
          </div>
        </div>
      </dl>
      <Button className="mt-4 w-full" variant="outline" size="sm" onClick={onMembers}>
        <Users aria-hidden="true" /> Thành viên & lời mời
      </Button>
    </section>
  );
}

export function OwnerOverview({
  data,
  onUpload,
  onMembers,
}: {
  data: DashboardData;
  onUpload: () => void;
  onMembers: () => void;
}) {
  const currentMetrics: CurrentMetric[] = [
    { id: "uploads", label: "Tổng hợp đồng", value: data.totalContracts, icon: FileUp, tone: "blue" },
    { id: "processing", label: "Đang xử lý", value: data.stats.processing, icon: Loader, tone: "amber" },
    { id: "violations", label: "Hợp đồng có vi phạm", value: data.stats.withViolations, icon: ShieldAlert, tone: "red" },
    { id: "success", label: "Đã rà soát", value: data.stats.reviewed, icon: CircleCheck, tone: "emerald" },
  ];
  return (
    <div className="grid min-w-0 gap-8">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="max-w-2xl">
          <p className="mb-2 text-xs font-medium text-muted-foreground">{data.organization.name}</p>
          <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight sm:text-[2rem]">
            Tổng quan tổ chức
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Theo dõi hợp đồng, tình trạng rà soát và những rủi ro cần ưu tiên xử lý.
          </p>
        </div>
        <Button onClick={onUpload}>
          Tải hợp đồng mới <Icon name="arrow" />
        </Button>
      </header>
      <VerificationNotice organizationId={data.organization.id} verification={data.organization.verification} />
      <StatGrid label="Chỉ số hợp đồng hiện tại">
        {currentMetrics.map((metric) => (
          <StatCard
            key={metric.id}
            label={metric.label}
            value={metric.value.toLocaleString("vi-VN")}
            hint="Toàn tổ chức · Hiện tại"
            icon={metric.icon}
            tone={metric.tone}
          />
        ))}
      </StatGrid>
      <div className="grid min-w-0 items-stretch gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.8fr)]">
        <RecentContractList contracts={data.contracts.slice(0, 5)} onUpload={onUpload} className="h-full" />
        <aside className="flex min-w-0 flex-col gap-5" aria-label="Tổ chức và hạn mức">
          <OrganizationCard data={data} onMembers={onMembers} />
          <AccountAllowance accountId={data.organization.id} compact className="flex-1" />
        </aside>
      </div>
      <RoleInsights role="owner" scopeId={data.organization.id} showMetrics={false} />
    </div>
  );
}
