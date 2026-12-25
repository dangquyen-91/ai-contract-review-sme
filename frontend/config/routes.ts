import type { DashboardRole } from "@/config/dashboard-roles";
export const routes = {
  dashboard: "/dashboard", contracts: "/contract", reviewWorkspace: "/review",
  members: "/members", settings: "/settings", reviewPolicy: "/review-policy", subscription: "/subscription", activity: "/activity",
  management: "/management", organizations: "/management/organizations", legalSources: "/management/legal-sources",
  admin: "/admin", users: "/admin/users",
  contract: (id: string) => "/contract/" + encodeURIComponent(id),
  review: (contractId: string, reviewId: string) => "/contract/" + encodeURIComponent(contractId) + "/reviews/" + encodeURIComponent(reviewId),
  uploadVersion: (contractId: string) => "/review?versionOf=" + encodeURIComponent(contractId),
  expertVerification: "/expert-verification",
  expertOverview: "/expert-verification/overview",
  expertMyWork: "/expert-verification/my-work",
  expertSchedule: "/expert-verification/schedule",
  home: (role: DashboardRole) => role === "administrator" ? "/admin" : role === "manager" ? "/management" : role === "expert" ? "/expert-verification/overview" : "/dashboard",
};
