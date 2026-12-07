"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { DashboardRole } from "@/config/dashboard-roles";
import type {
  OrganizationWorkflow,
  DashboardTab,
} from "@/hooks/organizations/use-organization-workflow";
import { DashboardShell, workspaceLabelFor } from "@/components/layouts/dashboard/dashboard-shell";
import { DashboardError } from "@/components/layouts/dashboard/dashboard-error";
import { DashboardSkeleton } from "@/components/layouts/dashboard/dashboard-skeleton";
import { getDashboardNavigation } from "@/config/dashboard-navigation";
import { useOrganizationDashboard } from "@/providers/dashboard-provider";
import { UploadedReviewDialog } from "@/components/review/upload/uploaded-review-dialog";
import type { OrganizationDashboardRole } from "@/lib/routing/organization-dashboard-route";
import { routes } from "@/config/routes";

export function OrganizationDashboardFrame({
  role,
  children,
}: {
  role: OrganizationDashboardRole;
  children: ReactNode;
}) {
  const workspace = useOrganizationDashboard();
  return (
    <>
      <OrganizationWorkspace role={role} workspace={workspace}>
        {children}
      </OrganizationWorkspace>
      <UploadedReviewDialog workspace={workspace} />
    </>
  );
}

export function OrganizationWorkspace({
  role,
  workspace,
  children,
}: {
  role: DashboardRole;
  workspace: OrganizationWorkflow;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const {
    data,
    error,
    isLoading,
    isFetching,
    dataUpdatedAt,
    refetch,
    activeTab,
    roleLabel,
    selectTab,
  } = workspace;
  const activeKey = pathname === "/reports" ? "reports" : pathname === routes.activity ? "activity" : pathname === routes.subscription ? "subscription" : pathname.startsWith("/management/organizations")
    ? "organizations"
    : pathname.startsWith("/management/legal-sources")
      ? "legal-sources"
      : activeTab;
  const mainClassName =
    role === "owner"
      ? [
          activeTab === "overview" &&
            "[&_>_section:first-child_h1]:text-[clamp(32px,_3vw,_38px)] [&_>_section:first-child_h1]:font-bold [&_>_section:first-child_h1]:leading-[1.15] [&_>_section:first-child_h1]:tracking-[-0.035em] [&_>_section:first-child_p:first-child]:text-[12px] [&_>_section:first-child_p:last-child]:text-[14px] [&_>_section:first-child_p:last-child]:leading-[1.6] [&_>_section:first-child_button:not([data-slot=button])]:inline-flex [&_>_section:first-child_button:not([data-slot=button])]:min-h-[44px] [&_>_section:first-child_button:not([data-slot=button])]:items-center [&_>_section:first-child_button:not([data-slot=button])]:justify-center [&_>_section:first-child_button:not([data-slot=button])]:gap-[8px] [&_>_section:first-child_button:not([data-slot=button])]:[border:0] [&_>_section:first-child_button:not([data-slot=button])]:rounded-[10px] [&_>_section:first-child_button:not([data-slot=button])]:[background:#2864dc] [&_>_section:first-child_button:not([data-slot=button])]:p-[0_20px] [&_>_section:first-child_button:not([data-slot=button])]:text-[#fff] [&_>_section:first-child_button:not([data-slot=button])]:text-[14px] [&_>_section:first-child_button:not([data-slot=button])]:font-semibold [&_>_section:first-child_button:not([data-slot=button])]:shadow-[0_10px_24px_-14px_#2864dc] [&_>_section:first-child_button:not([data-slot=button])]:cursor-pointer [&_>_section:first-child_button:not([data-slot=button]):hover]:[background:#1f4fb2] [&_>_section:first-child_button:not([data-slot=button])_svg]:w-[16px] [&_>_section:first-child_button:not([data-slot=button])_svg]:h-[16px] [&_>_section:nth-child(2)_article_>_:is(span,_small)]:block [&_>_section:nth-child(2)_article_>_:is(span,_small)]:text-[#65748b] [&_>_section:nth-child(2)_article_>_:is(span,_small)]:text-[12px] [&_>_section:nth-child(2)_article_>_:is(span,_small)]:leading-[1.4] [&_>_section:nth-child(2)_article_strong]:text-[32px] [&_>_div_section_h2]:text-[18px] [&_>_div_section_h2]:font-bold [&_>_div_section_h2]:leading-[1.3] [&_>_div_section_header_p]:text-[12px] [&_>_div_section_header_p]:leading-[1.5] [&_>_div_section_header_button:not([data-slot=button])]:text-[13px] [&_>_div_aside_section_p]:text-[13px] [&_>_div_aside_section_p]:leading-[1.5] [&_section_h3_+_p]:text-[13px] [&_section_h3_+_p]:leading-[1.5] [&_>_div_aside_section_dl_>_div]:text-[12px] [&_>_div_aside_section_dl_>_div]:leading-[1.5] [&_>_div_aside_section_:is(a,_button:not([data-slot=button]))]:text-[13px] max-[580px]:[&_>_section:first-child_h1]:text-[30px]",
          activeTab === "upload" &&
            "[&_>_section:first-child_h1]:text-[clamp(32px,_3vw,_38px)] [&_>_section:first-child_h1]:font-bold [&_>_section:first-child_h1]:leading-[1.15] [&_>_section:first-child_h1]:tracking-[-0.035em] [&_>_section:first-child_p:first-child]:text-[12px] [&_>_section:first-child_p:last-child]:text-[14px] [&_>_section:first-child_p:last-child]:leading-[1.6] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:inline-flex [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:min-h-[44px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:items-center [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:justify-center [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:gap-[8px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:[border:0] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:rounded-[10px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:[background:#2864dc] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:p-[0_20px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:text-[#fff] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:text-[14px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:font-semibold [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:shadow-[0_10px_24px_-14px_#2864dc] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:cursor-pointer [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]:hover:not(:disabled)]:[background:#1f4fb2] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]_svg]:w-[16px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]_svg]:h-[16px] [&_>_section:nth-child(2)_h2]:text-[18px] [&_>_section:nth-child(2)_h2]:font-bold [&_>_section:nth-child(2)_h2]:leading-[1.3] [&_>_section:nth-child(2)_aside_h2]:text-[18px] [&_>_section:nth-child(2)_aside_h2]:font-bold [&_>_section:nth-child(2)_aside_h2]:leading-[1.3] [&_>_section:nth-child(2)_+_section_h2]:text-[18px] [&_>_section:nth-child(2)_+_section_h2]:font-bold [&_>_section:nth-child(2)_+_section_h2]:leading-[1.3] [&_>_section:nth-child(2)_:is(label,_p,_small)]:text-[13px] [&_>_section:nth-child(2)_:is(label,_p,_small)]:leading-[1.5] [&_>_section:nth-child(2)_+_section_header_p]:text-[13px] [&_>_section:nth-child(2)_+_section_header_p]:leading-[1.5] [&_>_section:nth-child(2)_:is(input,_select)]:text-[13px] [&_>_section:nth-child(2)_:is(button,_a)]:text-[13px] max-[580px]:[&_>_section:first-child_h1]:text-[30px]",
          activeTab === "contracts" &&
            "[&_>_section:first-child_h1]:text-[clamp(32px,_3vw,_38px)] [&_>_section:first-child_h1]:font-bold [&_>_section:first-child_h1]:leading-[1.15] [&_>_section:first-child_h1]:tracking-[-0.035em] [&_>_section:first-child_p:first-child]:text-[12px] [&_>_section:first-child_p:last-child]:text-[14px] [&_>_section:first-child_p:last-child]:leading-[1.6] max-[580px]:[&_>_section:first-child_h1]:text-[30px]",
          activeTab === "administration" &&
            "[&_>_section:first-child_h1]:text-[clamp(32px,_3vw,_38px)] [&_>_section:first-child_h1]:font-bold [&_>_section:first-child_h1]:leading-[1.15] [&_>_section:first-child_h1]:tracking-[-0.035em] [&_>_section:first-child_p:first-child]:text-[12px] [&_>_section:first-child_p:last-child]:text-[14px] [&_>_section:first-child_p:last-child]:leading-[1.6] [&_>_div_h2]:text-[18px] [&_>_div_h2]:font-bold [&_>_div_h2]:leading-[1.3] [&_>_div_p]:text-[13px] [&_>_div_p]:leading-[1.5] [&_>_div_dl_>_div]:text-[12px] [&_>_div_dl_>_div]:leading-[1.5] [&_>_div_:is(button,_a)]:text-[13px] max-[580px]:[&_>_section:first-child_h1]:text-[30px]",
          activeTab === "members" &&
            "[&_h1]:text-[clamp(32px,_3vw,_38px)] [&_h1]:font-bold [&_h1]:leading-[1.15] [&_h1]:tracking-[-0.035em] [&_>_section:first-child_p:first-child]:text-[12px] [&_>_section:first-child_p:last-child]:text-[14px] [&_>_section:first-child_p:last-child]:leading-[1.6] max-[580px]:[&_h1]:text-[30px]",
        ]
          .filter(Boolean)
          .join(" ")
      : [
          activeTab === "upload" &&
            "[&_>_section:first-child_h1]:text-[clamp(32px,_3vw,_38px)] [&_>_section:first-child_h1]:font-bold [&_>_section:first-child_h1]:leading-[1.15] [&_>_section:first-child_h1]:tracking-[-0.035em] [&_>_section:first-child_p:first-child]:text-[12px] [&_>_section:first-child_p:last-child]:text-[14px] [&_>_section:first-child_p:last-child]:leading-[1.6] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:inline-flex [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:min-h-[44px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:items-center [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:justify-center [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:gap-[8px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:[border:0] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:rounded-[10px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:[background:#2864dc] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:p-[0_20px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:text-[#fff] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:text-[14px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:font-semibold [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:shadow-[0_10px_24px_-14px_#2864dc] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]]:cursor-pointer [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]:hover:not(:disabled)]:[background:#1f4fb2] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]_svg]:w-[16px] [&_>_section:nth-child(2)_form_button:not([data-slot=button])[type=submit]_svg]:h-[16px] [&_>_section:nth-child(2)_h2]:text-[18px] [&_>_section:nth-child(2)_h2]:font-bold [&_>_section:nth-child(2)_h2]:leading-[1.3] [&_>_section:nth-child(2)_aside_h2]:text-[18px] [&_>_section:nth-child(2)_aside_h2]:font-bold [&_>_section:nth-child(2)_aside_h2]:leading-[1.3] [&_>_section:nth-child(2)_+_section_h2]:text-[18px] [&_>_section:nth-child(2)_+_section_h2]:font-bold [&_>_section:nth-child(2)_+_section_h2]:leading-[1.3] [&_>_section:nth-child(2)_:is(label,_p,_small)]:text-[13px] [&_>_section:nth-child(2)_:is(label,_p,_small)]:leading-[1.5] [&_>_section:nth-child(2)_+_section_header_p]:text-[13px] [&_>_section:nth-child(2)_+_section_header_p]:leading-[1.5] [&_>_section:nth-child(2)_:is(input,_select)]:text-[13px] [&_>_section:nth-child(2)_:is(button,_a)]:text-[13px] max-[580px]:[&_>_section:first-child_h1]:text-[30px]",
          activeTab === "contracts" &&
            "[&_>_section:first-child_h1]:text-[clamp(32px,_3vw,_38px)] [&_>_section:first-child_h1]:font-bold [&_>_section:first-child_h1]:leading-[1.15] [&_>_section:first-child_h1]:tracking-[-0.035em] [&_>_section:first-child_p:first-child]:text-[12px] [&_>_section:first-child_p:last-child]:text-[14px] [&_>_section:first-child_p:last-child]:leading-[1.6] max-[580px]:[&_>_section:first-child_h1]:text-[30px]",
        ]
          .filter(Boolean)
          .join(" ");
  if (isLoading) return <DashboardSkeleton />;
  if (error || !data)
    return <DashboardError error={error} onRetry={() => refetch()} />;
  return (
    <DashboardShell
      role={role}
      activeKey={activeKey}
      sectionLabel={
        getDashboardNavigation(role).find((item) => item.key === activeKey)
          ?.label ??
        (activeTab === "upload"
          ? "Tải & rà soát"
          : activeTab === "contracts"
            ? "Hợp đồng"
            : activeTab)
      }
      workspaceName={data.organization.name}
      workspaceLabel={workspaceLabelFor(role)}
      name={data.user?.name ?? "Tài khoản LawScan"}
      roleLabel={roleLabel}
      onNavigate={(key) => selectTab(key as DashboardTab)}
      contractCount={data.totalContracts}
      className="text-sm leading-normal"
      mainClassName={
        pathname === "/reports" || activeTab === "overview" || activeTab === "upload" || activeTab === "contracts" ? "" : mainClassName
      }
    >
      {activeTab !== "upload" &&
        activeTab !== "contracts" &&
        role !== "owner" && (
          <div className={"mb-[14px] text-[12px] text-[#708099]"} role="status">
            {isFetching
              ? "Đang cập nhật dữ liệu…"
              : dataUpdatedAt
                ? "Cập nhật lúc " +
                  new Date(dataUpdatedAt).toLocaleTimeString("vi-VN")
                : ""}
            {data.stats.processing > 0 && (
              <span> · Tự cập nhật khi AI đang xử lý</span>
            )}
          </div>
        )}
      {children}
    </DashboardShell>
  );
}
