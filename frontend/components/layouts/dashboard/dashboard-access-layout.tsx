import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { StaffOrganizationRequired } from "@/components/organizations/staff-organization-required";
import { getSession } from "@/lib/auth/session";
import { workspacePath } from "@/lib/routing/workspace-path";
import type { OrganizationDashboardRole } from "@/lib/routing/organization-dashboard-route";
import { OrganizationDashboardFrame } from "@/components/layouts/dashboard/organization-workspace";

export async function DashboardAccessLayout({ role, children }: { role: "user" | OrganizationDashboardRole; children: ReactNode }) {
  const user = (await getSession())?.user ?? null;
  if (!user) redirect("/login");
  if (user.role !== role) redirect(workspacePath(user));

  if (role === "user") {
    return children;
  }

  if (!user.orgId) {
    if (role === "owner") redirect("/select-organization");
    return <StaffOrganizationRequired email={user.email} role={role} />;
  }
  return <OrganizationDashboardFrame role={role}>{children}</OrganizationDashboardFrame>;
}
