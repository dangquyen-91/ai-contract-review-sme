"use client";

import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { contractTypeLabels } from "@/config/contract-display";
import { verificationStatuses } from "@/lib/review/verification-display";
import type { VerificationController } from "@/hooks/expert-verification/use-verification-controller";
import type { ExpertVerificationStatus } from "@/types/expert-verification";
import { VerificationBackButton } from "./verification-back-button";
import { VerificationRequestInfo } from "./verification-request-info";

const statusTones: Record<ExpertVerificationStatus, "warning" | "info" | "success" | "danger"> = {
  requested: "warning",
  in_progress: "info",
  approved: "success",
  returned: "danger",
};

export function VerificationWorkspaceHeader({
  controller,
  chat,
}: {
  controller: VerificationController;
  /** Optional conversation button, shown with the other actions. */
  chat?: ReactNode;
}) {
  const { workspace, query, command, editable, disabled, pendingCount, execute, openDialog } = controller;
  if (!workspace) return null;
  const session = workspace.verification;
  const type = contractTypeLabels[workspace.contract.type ?? ""];
  return (
    <header className="space-y-3 rounded-xl border border-border bg-card p-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <VerificationBackButton historical={workspace.historical} />
        <Badge role="status" variant={statusTones[session.status]} className="text-ui-caption">
          {verificationStatuses[session.status].label}
        </Badge>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="m-0 max-w-[60ch] break-words text-ui-dialog font-semibold tracking-tight [overflow-wrap:anywhere]">
            {workspace.contract.title}
          </h1>
          {type && (
            <p className="mb-0 mt-1 text-ui-meta text-muted-foreground">
              {type}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={query.isFetching || command.isPending}
            onClick={() => {
              void query.refetch();
            }}
          >
            <RefreshCw
              aria-hidden="true"
              className={query.isFetching ? "animate-spin motion-reduce:animate-none" : ""}
            />
            Làm mới
          </Button>
          {chat}
          {!workspace.historical && session.status === "requested" && (
            <Button
              size="sm"
              loading={command.isPending}
              disabled={query.isError}
              onClick={() => {
                void execute({ kind: "start" });
              }}
            >
              Nhận xác minh
            </Button>
          )}
          {editable && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => openDialog({ mode: "return" })}
              >
                Trả lại yêu cầu
              </Button>
              <Button
                size="sm"
                disabled={disabled || pendingCount > 0}
                title={pendingCount ? `Còn ${pendingCount} vấn đề chưa được xử lý` : undefined}
                onClick={() => openDialog({ mode: "approve" })}
              >
                Hoàn tất kiểm tra
              </Button>
            </>
          )}
        </div>
      </div>
      {workspace.historical && (
        <p className="m-0 rounded-lg border border-blue-200 bg-blue-50 p-3 text-ui text-blue-950">
          Bản lưu lần xác minh {session.attempt} · Chỉ đọc. Nội dung phản ánh
          thời điểm kết thúc lần xác minh này, có thể khác phiên bản hợp đồng
          hiện tại.
        </p>
      )}
      {session.status === "requested" && (
        <p className="m-0 text-ui-meta text-muted-foreground">
          Bản xem trước đã che thông tin. Nhận xác minh để bắt đầu kiểm tra.
        </p>
      )}
      {!editable && session.status === "in_progress" && (
        <p className="m-0 text-ui-meta text-muted-foreground">
          Chỉ chuyên gia đã nhận yêu cầu mới được thay đổi kết quả.
        </p>
      )}
      <VerificationRequestInfo verification={session} />
    </header>
  );
}
