"use client";

import { AlertTriangle, CheckCircle2, Clock, FileText } from "lucide-react";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import type { ContractTrackingController } from "@/hooks/contracts/use-contract-tracking-list";

export function ContractTrackingStats({ controller }: { controller: ContractTrackingController }) {
  const { query, setFilter, resetFilters } = controller;
  const stats = query.data?.stats;
  const pending = query.isPending;
  if (!pending && !stats) return null;

  return (
    <StatGrid label="Tổng quan hợp đồng" busy={query.isFetching}>
      <StatCard
        label="Tổng hợp đồng"
        value={stats?.total ?? 0}
        hint="Tất cả hợp đồng trong không gian này"
        icon={FileText}
        tone="blue"
        pending={pending}
        onClick={() => { void resetFilters(); }}
      />
      <StatCard
        label="Đã rà soát"
        value={stats?.reviewed ?? 0}
        hint="Đã có báo cáo AI"
        icon={CheckCircle2}
        tone="emerald"
        pending={pending}
        onClick={() => { void setFilter({ status: "reviewed" }); }}
      />
      <StatCard
        label="Đang xử lý"
        value={stats?.processing ?? 0}
        hint="AI đang trích xuất hoặc rà soát"
        icon={Clock}
        tone="violet"
        pending={pending}
        onClick={() => { void setFilter({ status: "processing" }); }}
      />
      <StatCard
        label="Có vi phạm"
        value={stats?.withViolations ?? 0}
        hint="Phiên bản hiện tại có điều khoản vi phạm"
        icon={AlertTriangle}
        tone="red"
        pending={pending}
        onClick={() => { void setFilter({ issues: "violations" }); }}
      />
    </StatGrid>
  );
}
