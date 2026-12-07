"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { changePasswordFormSchema } from "@/schemas/profile.schema";
import { useChangeProfilePassword } from "@/hooks/profile/use-profile";
import { AuthInput } from "./auth-input";

/**
 * First sign-in of an internal account: the temporary password from the Owner must be
 * replaced before anything else. Changing it ends the session, so the user signs in again.
 */
export function RequiredPasswordChangeForm({ loginEmail }: { loginEmail: string }) {
  const mutation = useChangeProfilePassword();
  const router = useRouter();
  const lock = useRef(false);
  const [visible, setVisible] = useState(false);
  const [changed, setChanged] = useState(false);
  const form = useForm({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });
  const errors = form.formState.errors;
  const busy = mutation.isPending || form.formState.isSubmitting || changed;

  async function changePassword({ currentPassword, newPassword }: { currentPassword: string; newPassword: string }) {
    if (lock.current) return;
    lock.current = true;
    try {
      await mutation.mutateAsync({ currentPassword, newPassword });
      setChanged(true);
      toast.success("Đã đổi mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới.");
      router.replace("/login");
      router.refresh();
    } catch {
      /* The error is shown below; keep what was typed. */
    } finally {
      lock.current = false;
    }
  }

  return (
    <section className="w-full max-w-[460px] rounded-2xl bg-white p-2 max-[840px]:border max-[840px]:p-6">
      <span className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-blue-600">
        <Icon name="lock" className="h-6 w-6" />
      </span>
      <p className="mb-2 text-xs font-bold uppercase tracking-widest text-blue-600">Lần đăng nhập đầu tiên</p>
      <h1 className="text-3xl font-bold tracking-tight">Đổi mật khẩu tạm</h1>
      <p className="mb-6 mt-3 text-sm leading-6 text-[#65748b]">
        Tài khoản <strong className="break-all">{loginEmail}</strong> đang dùng mật khẩu tạm do Owner cấp. Hãy đặt mật
        khẩu của riêng bạn để tiếp tục. Sau khi đổi, bạn đăng nhập lại bằng mật khẩu mới.
      </p>
      <form noValidate className="grid gap-5" onSubmit={(event) => { void form.handleSubmit(changePassword)(event); }}>
        <AuthInput
          id="required-current-password"
          label="Mật khẩu tạm"
          icon="lock"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          disabled={busy}
          error={errors.currentPassword?.message}
          {...form.register("currentPassword")}
        />
        <AuthInput
          id="required-new-password"
          label="Mật khẩu mới"
          icon="lock"
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Tối thiểu 12 ký tự"
          disabled={busy}
          error={errors.newPassword?.message}
          {...form.register("newPassword")}
        />
        <AuthInput
          id="required-confirm-password"
          label="Nhập lại mật khẩu mới"
          icon="lock"
          type={visible ? "text" : "password"}
          autoComplete="new-password"
          disabled={busy}
          error={errors.confirmPassword?.message}
          {...form.register("confirmPassword")}
        />
        <label className="flex w-fit items-center gap-2 text-xs text-slate-500">
          <input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} />
          Hiện mật khẩu
        </label>
        {mutation.error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{mutation.error.message}</p>
        )}
        <Button type="submit" disabled={busy} loading={busy}>Đổi mật khẩu</Button>
      </form>
    </section>
  );
}
