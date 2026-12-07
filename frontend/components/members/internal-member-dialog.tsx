"use client";

import { useState, type FormEvent } from "react";
import { UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { InternalMemberCredentials } from "@/types/invitations";
import { MemberCredentials } from "./member-credentials";

export const INTERNAL_USERNAME = /^[a-z0-9](?:[a-z0-9._-]{1,28})[a-z0-9]$/;

/**
 * Creates an internal Staff account for someone without a real mailbox, then shows its
 * sign-in details once. `credentials` switches the dialog to that second step.
 */
export function InternalMemberDialog({ organizationName, accountDomain, submitting, error, credentials, onSubmit, onClose }: {
  organizationName: string;
  accountDomain?: string;
  submitting: boolean;
  error?: string;
  credentials: InternalMemberCredentials | null;
  onSubmit: (input: { name: string; username: string }) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [touched, setTouched] = useState(false);
  const normalized = username.trim().toLowerCase();
  const usernameError = touched && normalized && !INTERNAL_USERNAME.test(normalized)
    ? "Dài 3–30 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới; không bắt đầu hay kết thúc bằng dấu."
    : undefined;
  const field = "mt-2 h-11 w-full rounded-lg border border-input bg-card px-3 text-ui outline-none focus:border-ring focus:ring-2 focus:ring-ring/25 disabled:opacity-60";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched(true);
    if (name.trim().length < 2 || !INTERNAL_USERNAME.test(normalized)) return;
    onSubmit({ name: name.trim(), username: normalized });
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !submitting) onClose(); }}>
      <DialogContent busy={submitting} className="sm:max-w-[500px] sm:p-8">
        <DialogHeader className="text-left">
          <span className="mb-2 grid size-11 place-items-center rounded-xl bg-accent text-primary">
            <UserRoundPlus className="size-5" aria-hidden="true" />
          </span>
          <DialogTitle className="text-ui-dialog font-bold">
            {credentials ? "Đã tạo tài khoản nội bộ" : "Tạo tài khoản nội bộ"}
          </DialogTitle>
          <DialogDescription>
            {credentials
              ? `${credentials.name} đã là Staff của ${organizationName}.`
              : `Dành cho nhân viên không có email thật. Bạn quản lý tài khoản và đặt lại mật khẩu khi họ quên.`}
          </DialogDescription>
        </DialogHeader>

        {credentials ? (
          <>
            <MemberCredentials credentials={credentials} />
            <div className="flex justify-end pt-1">
              <Button onClick={onClose}>Xong</Button>
            </div>
          </>
        ) : (
          <form aria-busy={submitting} className="mt-2 space-y-5" onSubmit={submit} noValidate>
            <label className="block text-ui font-semibold">
              Họ và tên
              <input
                disabled={submitting}
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nguyễn Văn A"
                className={field}
              />
              {touched && name.trim().length < 2 && (
                <span className="mt-1.5 block text-ui-meta font-normal text-red-600">Họ tên cần ít nhất 2 ký tự.</span>
              )}
            </label>
            <label className="block text-ui font-semibold">
              Tên đăng nhập
              <span className={`${field} flex items-center gap-0 px-0`}>
                <input
                  disabled={submitting}
                  required
                  maxLength={30}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  onBlur={() => setTouched(true)}
                  placeholder="nguyenvana"
                  aria-invalid={Boolean(usernameError)}
                  className="h-full min-w-0 flex-1 bg-transparent px-3 outline-none"
                />
                <span className="shrink-0 truncate pr-3 text-ui-meta font-normal text-muted-foreground">
                  @{accountDomain ?? "…"}.lawscan.local
                </span>
              </span>
              {usernameError ? (
                <span className="mt-1.5 block text-ui-meta font-normal text-red-600">{usernameError}</span>
              ) : (
                <span className="mt-1.5 block text-ui-meta font-normal text-muted-foreground">
                  Nhân viên đăng nhập bằng địa chỉ này. Địa chỉ không nhận được email.
                </span>
              )}
            </label>
            <p className="rounded-lg bg-muted px-3 py-2.5 text-ui-meta leading-5 text-muted-foreground">
              Hệ thống tạo mật khẩu tạm và chỉ hiện một lần. Tài khoản chiếm 1 chỗ trong gói; khi xóa khỏi tổ chức, tài
              khoản sẽ bị khóa.
            </p>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-3 pt-1">
              <Button variant="outline" disabled={submitting} onClick={onClose}>Hủy</Button>
              <Button type="submit" loading={submitting}>{submitting ? "Đang tạo…" : "Tạo tài khoản"}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
