import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthBrandPanel } from "@/components/auth/auth-brand-panel";
import { RequiredPasswordChangeForm } from "@/components/auth/required-password-change-form";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Đổi mật khẩu tạm | LawScan", robots: { index: false, follow: false } };

export default async function ChangePasswordPage() {
  const user = (await getSession())?.user;
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/dashboard");
  return (
    <AuthShell panel={<AuthBrandPanel />}>
      <RequiredPasswordChangeForm loginEmail={user.email} />
    </AuthShell>
  );
}
