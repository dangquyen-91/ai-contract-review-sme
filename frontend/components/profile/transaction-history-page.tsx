"use client";

import {
  DashboardShell,
  workspaceLabelFor,
} from "@/components/layouts/dashboard/dashboard-shell";
import { PaymentHistory } from "@/components/subscription/payment-history";
import { roleLabels } from "@/config/dashboard-roles";
import { useProfile } from "@/hooks/profile/use-profile";
import { billingAccountId } from "@/lib/subscription/billing-account";
import { workspacePath } from "@/lib/routing/workspace-path";
import type { AuthUser } from "@/types/auth";

/** Plan purchases, renewals and top-ups paid by this account or its organization. */
export function TransactionHistoryPage({ initialUser }: { initialUser: AuthUser }) {
  const { data: profile } = useProfile();
  const user = initialUser;
  const accountId = billingAccountId(user);
  const organization = user.role === "owner";

  return (
    <DashboardShell
      role={user.role}
      activeKey="profile"
      sectionLabel="Lịch sử giao dịch"
      workspaceName={profile?.organization?.name ?? "Tài khoản cá nhân"}
      workspaceLabel={workspaceLabelFor(user.role)}
      name={profile?.user.name ?? user.name}
      roleLabel={roleLabels[user.role] ?? user.role}
      homeHref={workspacePath(user)}
    >
      <div className="mx-auto max-w-[1120px]">
        <header className="mb-7">
          <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">
            Lịch sử giao dịch
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {organization
              ? "Các giao dịch mua gói, gia hạn và mua thêm lượt của tổ chức."
              : "Các giao dịch mua gói, gia hạn và mua thêm lượt của tài khoản."}
          </p>
        </header>
        {accountId ? (
          <PaymentHistory orgId={accountId} />
        ) : (
          <p role="alert" className="rounded-2xl border bg-white p-6 text-sm text-slate-500">
            Không tìm thấy tài khoản thanh toán.
          </p>
        )}
      </div>
    </DashboardShell>
  );
}
