import { routes } from "@/config/routes";
import type { AuthUser } from "@/types/auth";

export function needsOnboarding(user: AuthUser) {
  if (!["user", "owner", "staff"].includes(user.role)) return false;
  const isOrganizationMember = Boolean(user.orgId)
    && ["owner", "staff"].includes(user.role);
  return !user.hasCompletedOnboarding && !isOrganizationMember;
}

export function workspacePath(user: AuthUser | null) {
  if (!user) return "/login";
  if (["administrator", "manager", "staff", "expert"].includes(user.role)) return routes.home(user.role);
  if (needsOnboarding(user)) return "/select-organization";
  return user.role === "user" ? routes.reviewWorkspace : routes.dashboard;
}
