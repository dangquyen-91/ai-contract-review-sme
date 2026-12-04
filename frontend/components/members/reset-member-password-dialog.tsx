"use client";

import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { InternalMemberCredentials, OrganizationMember } from "@/types/invitations";
import { MemberCredentials } from "./member-credentials";

/** Confirms resetting an internal account's password, then shows the new temporary one once. */
export function ResetMemberPasswordDialog({ member, busy, error, credentials, onConfirm, onClose }: {
  member: OrganizationMember;
  busy: boolean;
  error?: string;
  credentials: InternalMemberCredentials | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent busy={busy} className="sm:max-w-[500px]">
        <DialogHeader className="text-left">
          <span className="mb-2 grid size-11 place-items-center rounded-xl bg-accent text-primary">
            <KeyRound size={22} aria-hidden="true" />
          </span>
          <DialogTitle>{credentials ? "Đã đặt lại mật khẩu" : "Đặt lại mật khẩu?"}</DialogTitle>
          <DialogDescription>
            {credentials
              ? "Gửi mật khẩu tạm mới cho nhân viên. Họ sẽ phải đổi mật khẩu khi đăng nhập."
              : "Hệ thống tạo mật khẩu tạm mới. Mật khẩu cũ hết hiệu lực và mọi thiết bị đang đăng nhập sẽ bị đăng xuất."}
          </DialogDescription>
        </DialogHeader>
        {credentials ? (
          <>
            <MemberCredentials credentials={credentials} />
            <div className="flex justify-end pt-1"><Button onClick={onClose}>Xong</Button></div>
          </>
        ) : (
          <>
            <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="break-words text-sm font-semibold">{member.name}</p>
              <p className="mt-1 break-all text-sm text-slate-500">{member.email}</p>
            </div>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <div className="flex flex-wrap justify-end gap-3 pt-2">
              <Button variant="outline" disabled={busy} onClick={onClose}>Hủy</Button>
              <Button loading={busy} onClick={onConfirm}>Đặt lại mật khẩu</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
