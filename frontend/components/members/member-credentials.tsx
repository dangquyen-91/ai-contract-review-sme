"use client";

import { useState } from "react";
import { Check, Copy, TriangleAlert } from "lucide-react";
import type { InternalMemberCredentials } from "@/types/invitations";

/** Sign-in details of an internal account, shown to the Owner only once. */
export function MemberCredentials({ credentials }: { credentials: InternalMemberCredentials }) {
  return (
    <div className="grid gap-3">
      <p className="m-0 flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm leading-6 text-amber-900">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Mật khẩu tạm <strong>chỉ hiển thị một lần</strong>. Hãy sao chép và gửi riêng cho {credentials.name}. Lần đăng nhập
          đầu, nhân viên sẽ phải đổi sang mật khẩu của mình.
        </span>
      </p>
      <CredentialRow label="Tên đăng nhập" value={credentials.loginEmail} />
      <CredentialRow label="Mật khẩu tạm" value={credentials.temporaryPassword} secret />
      <CopyButton
        label="Sao chép cả hai"
        value={`Tên đăng nhập: ${credentials.loginEmail}\nMật khẩu tạm: ${credentials.temporaryPassword}`}
        wide
      />
    </div>
  );
}

function CredentialRow({ label, value, secret = false }: { label: string; value: string; secret?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-xs font-medium text-slate-500">{label}</p>
        <p
          className={`m-0 mt-0.5 break-all text-sm font-semibold text-slate-900 ${secret ? "font-mono tracking-wider" : ""}`}
        >
          {value}
        </p>
      </div>
      <CopyButton label={`Sao chép ${label.toLowerCase()}`} value={value} />
    </div>
  );
}

function CopyButton({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* Clipboard may be blocked; the value stays visible to copy by hand. */
    }
  }
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={wide ? undefined : label}
      className={
        wide
          ? "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          : "grid size-8 shrink-0 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-white hover:text-slate-900"
      }
    >
      <Icon className={`size-4 ${copied ? "text-emerald-600" : ""}`} aria-hidden="true" />
      {wide && (copied ? "Đã sao chép" : label)}
    </button>
  );
}
