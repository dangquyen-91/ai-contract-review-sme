"use client";

import type { ReactNode } from "react";
import { DashboardShell, workspaceLabelFor } from "@/components/layouts/dashboard/dashboard-shell";
import { roleLabels } from "@/config/dashboard-roles";
import { useDashboardWorkspace } from "@/hooks/dashboard/use-dashboard-workspace";
import type { AuthUser } from "@/types/auth";

export function StudioShell({
  user,
  organizationName,
  blockNavigation = false,
  children,
}: {
  user: AuthUser;
  organizationName?: string;
  blockNavigation?: boolean;
  children: ReactNode;
}) {
  const { data } = useDashboardWorkspace();
  return (
    <DashboardShell
      role={user.role}
      activeKey="drafts"
      sectionLabel="Soạn hợp đồng"
      workspaceName={data?.organization.name || organizationName || (user.role === "user" ? user.name : "")}
      workspaceLabel={workspaceLabelFor(user.role)}
      name={user.name}
      roleLabel={roleLabels[user.role]}
      contractCount={data?.totalContracts}
      layout="editor"
      className={user.role === "user" ? "" : "text-sm leading-normal"}
      blockNavigation={blockNavigation}
    >
      {children}
    </DashboardShell>
  );
}
