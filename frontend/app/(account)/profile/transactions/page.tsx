import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { AccountProvider } from "@/providers/account-provider";
import { SessionKeeper } from "@/components/auth/session-keeper";
import { TransactionHistoryPage } from "@/components/profile/transaction-history-page";
import { canViewTransactions } from "@/lib/subscription/billing-account";

export const metadata: Metadata = {
  title: "Lịch sử giao dịch | LawScan",
  robots: { index: false, follow: false },
};

export default async function TransactionsPage() {
  const user = (await getSession())?.user;
  if (!user) redirect("/login?returnTo=%2Fprofile");
  if (user.mustChangePassword) redirect("/change-password");
  // Only the payer has transactions: a personal account or an organization Owner.
  if (!canViewTransactions(user)) redirect("/profile");
  return (
    <AccountProvider>
      <SessionKeeper />
      <TransactionHistoryPage initialUser={user} />
    </AccountProvider>
  );
}
