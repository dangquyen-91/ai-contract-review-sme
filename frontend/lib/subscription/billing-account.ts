import type { AuthUser } from "@/types/auth";

export function billingAccountId(
  user: Pick<AuthUser, "id" | "role" | "orgId">,
) {
  return user.orgId || (user.role === "user" ? user.id : null);
}

/** Only the payer buys plans: a personal account or the organization Owner. */
export function canViewTransactions(user: Pick<AuthUser, "role">) {
  return user.role === "user" || user.role === "owner";
}
