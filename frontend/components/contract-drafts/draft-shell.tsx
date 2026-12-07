"use client";
import type { ReactNode } from 'react';
import { DashboardShell, workspaceLabelFor } from '@/components/layouts/dashboard/dashboard-shell';
import { roleLabels } from '@/config/dashboard-roles';
import { useDashboardWorkspace } from '@/hooks/dashboard/use-dashboard-workspace';
import type { AuthUser } from '@/types/auth';

/** The shared dashboard sidebar and header, fed by the same data as the other dashboard pages. */
export function DraftShell({ user, organizationName, blockNavigation = false, children }: { user: AuthUser; organizationName?: string; blockNavigation?: boolean; children: ReactNode }) {
  const { data } = useDashboardWorkspace();
  return (
    <DashboardShell
      role={user.role}
      activeKey="drafts"
      sectionLabel="Tạo hợp đồng"
      workspaceName={data?.organization.name || organizationName || (user.role === 'user' ? user.name : '')}
      workspaceLabel={workspaceLabelFor(user.role)}
      name={user.name}
      roleLabel={roleLabels[user.role]}
      contractCount={data?.totalContracts}
      billingAccountId={data?.contractScopeId}
      blockNavigation={blockNavigation}
      // Organization pages render the shell at 14px; personal pages use the default size.
      className={user.role === 'user' ? '' : 'text-sm leading-normal'}
    >
      <div className="mx-auto max-w-[1180px]">{children}</div>
    </DashboardShell>
  );
}
