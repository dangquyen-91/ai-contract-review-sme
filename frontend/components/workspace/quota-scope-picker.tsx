"use client";

import Link from "next/link";
import { WorkspaceIcon } from "@/components/layouts/dashboard/workspace-icon";
import { routes } from "@/config/routes";
import { useWorkspaceAllowance } from "@/hooks/dashboard/use-workspace-allowance";
import { quotaUnitName, workspaceQuotaLabel, type QuotaKind } from "@/lib/workspace/quota-label";
import type { Workspace, WorkspaceSummary } from "@/types/auth";

/**
 * The allowance new work is charged to: the organization for its members, the account
 * itself for a personal account. An account never switches between the two.
 */
export function QuotaScopePicker({ kind }: { kind: QuotaKind; disabled?: boolean }) {
  const { user, workspaces } = useWorkspaceAllowance();
  if (!user) return null;
  const key: Workspace = user.organizationMembership ? "organization" : "personal";
  return <QuotaAllowance workspace={workspaces.find((item) => item.key === key)} kind={kind} scope={key} />;
}

/** What the Owner can do: an organization without any plan may still be waiting for its license approval. */
function OwnerActions({ status }: { status: WorkspaceSummary["status"] }) {
  const link = "font-semibold underline underline-offset-2";
  return (
    <>
      {" · "}
      {status === "unsubscribed" && (
        <>
          <Link href={routes.settings} className={link}>Kiểm tra xác thực doanh nghiệp</Link>
          {" hoặc "}
        </>
      )}
      <Link href={routes.subscription} className={link}>{status === "unsubscribed" ? "xem gói dịch vụ" : "Gia hạn gói"}</Link>
    </>
  );
}

/** Read-only allowance of the account's workspace. */
function QuotaAllowance({ workspace, kind, scope }: { workspace?: WorkspaceSummary; kind: QuotaKind; scope: Workspace }) {
  const unit = quotaUnitName(kind);
  if (!workspace) {
    return (
      <div aria-busy="true" className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <span className="size-9 shrink-0 animate-pulse rounded-lg bg-slate-100" />
        <span className="grid flex-1 gap-2">
          <span className="h-3 w-40 animate-pulse rounded bg-slate-100" />
          <span className="h-2 w-full animate-pulse rounded bg-slate-100" />
        </span>
      </div>
    );
  }

  const active = workspace.status === "active" && !!workspace.plan;
  const { available, limit } = workspace[kind];
  const percent = active && limit > 0 ? Math.min(100, Math.round((available / limit) * 100)) : 0;
  const low = active && available <= Math.max(1, Math.floor(limit * 0.2));
  const owner = scope === "organization" ? "tổ chức" : "bạn";

  return (
    <section
      aria-label={`Hạn mức ${unit}`}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
    >
      <WorkspaceIcon workspace={scope} className="size-9" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-sm font-semibold text-slate-900">{workspace.name}</span>
          {workspace.plan && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              {workspace.plan.name}
            </span>
          )}
        </div>
        {active ? (
          <div
            role="progressbar"
            aria-label={`Còn ${available}/${limit} ${unit}`}
            aria-valuemin={0}
            aria-valuemax={limit}
            aria-valuenow={available}
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
          >
            <div
              className={`h-full rounded-full ${low ? "bg-amber-500" : "bg-blue-600"}`}
              style={{ width: `${percent}%` }}
            />
          </div>
        ) : (
          <p className="mb-0 mt-1 text-xs text-amber-700">
            {workspaceQuotaLabel(workspace, kind)}
            {scope === "personal" ? "." : workspace.role === "owner" ? <OwnerActions status={workspace.status} /> : " · Liên hệ chủ tổ chức để được hỗ trợ."}
          </p>
        )}
      </div>
      {active && (
        <p className="m-0 shrink-0 text-right">
          <span className={`text-lg font-semibold tabular-nums ${low ? "text-amber-700" : "text-slate-900"}`}>
            {available}
          </span>
          <span className="text-sm text-slate-500">/{limit}</span>
          <span className="block text-xs text-slate-500">
            {unit} còn lại của {owner}
          </span>
        </p>
      )}
    </section>
  );
}
