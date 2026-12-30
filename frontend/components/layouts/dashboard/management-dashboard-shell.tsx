"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { DashboardShell } from "./dashboard-shell";
import { routes } from "@/config/routes";
import { criteriaSetsPath } from "@/config/criteria-sets";

const sections: { matches: (pathname: string) => boolean; key: string; label: string }[] = [
  { matches: (pathname) => pathname.startsWith("/management/contract-templates"), key: "contract-templates", label: "Mẫu hợp đồng" },
  { matches: (pathname) => pathname.startsWith(criteriaSetsPath), key: "criteria-sets", label: "Bộ tiêu chí rà soát" },
  { matches: (pathname) => pathname.startsWith("/management/plans"), key: "plan-catalog", label: "Quản lý gói" },
  { matches: (pathname) => pathname.startsWith("/management/payments"), key: "payments", label: "Lịch sử giao dịch" },
  { matches: (pathname) => pathname.startsWith("/management/expert-feedback"), key: "expert-feedback", label: "Đánh giá chuyên gia" },
  { matches: (pathname) => pathname === "/management/reports", key: "reports", label: "Báo cáo kho pháp lý" },
  { matches: (pathname) => pathname === "/management", key: "overview", label: "Tổng quan" },
  { matches: (pathname) => pathname.startsWith(routes.legalSources), key: "legal-sources", label: "Kho pháp lý" },
];

export function ManagementDashboardShell({ name, children }: { name: string; children: ReactNode }) {
  const pathname = usePathname();
  const section = sections.find((entry) => entry.matches(pathname)) ?? { key: "organizations", label: "Tổ chức" };
  return (
    <DashboardShell
      role="manager"
      activeKey={section.key}
      sectionLabel={section.label}
      workspaceName="LawScan"
      workspaceLabel="Không gian quản lý hệ thống"
      name={name}
      roleLabel="Quản trị viên"
    >
      {children}
    </DashboardShell>
  );
}
