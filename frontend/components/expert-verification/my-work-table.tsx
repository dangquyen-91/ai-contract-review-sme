"use client";

import { ArrowRight, LockKeyhole, MessageSquareText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { contractTypeLabels } from "@/config/contract-display";
import {
  verificationDate,
  verificationStatuses,
} from "@/lib/review/verification-display";
import { VerificationWorkspaceLink } from "./verification-workspace-link";
import {
  VerificationListDate,
  VerificationListPerson,
} from "./verification-list-meta";
import type { ExpertWorkItem } from "@/types/expert-work";

function WorkItemAction({ item }: { item: ExpertWorkItem }) {
  if (!item.available) {
    return (
      <span className="text-ui-caption leading-5 text-muted-foreground">
        Hợp đồng không còn khả dụng
      </span>
    );
  }
  return (
    <Button
      asChild
      variant={item.status === "in_progress" ? "default" : "outline"}
      size="sm"
      className="w-full xl:w-auto"
    >
      <VerificationWorkspaceLink
        href={`/expert-verification/${encodeURIComponent(item.reviewId)}${item.historical ? `?attempt=${item.attempt}` : ""}`}
      >
        {item.status === "in_progress" ? "Tiếp tục xử lý" : "Xem kết quả"}
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </VerificationWorkspaceLink>
    </Button>
  );
}

function WorkStatus({ item }: { item: ExpertWorkItem }) {
  const labels = {
    in_progress: "Đang xử lý",
    approved: "Đã hoàn tất",
    returned: "Đã trả lại",
  };
  const tones = {
    in_progress: "info",
    approved: "success",
    returned: "danger",
  } as const;
  return (
    <Badge
      variant={tones[item.status]}
      title={verificationStatuses[item.status].label}
    >
      {labels[item.status]}
    </Badge>
  );
}

function WorkDecision({ item }: { item: ExpertWorkItem }) {
  if (item.status === "in_progress") return null;
  return (
    <details className="mt-3 text-ui-caption">
      <summary
        className={`cursor-pointer rounded-sm font-medium leading-5 focus-visible:outline-2 focus-visible:outline-ring ${item.status === "returned" ? "text-rose-800" : "text-emerald-800"}`}
      >
        <MessageSquareText
          className="mr-1 inline size-3.5 align-[-2px]"
          aria-hidden="true"
        />
        {item.status === "returned" ? "Lý do trả lại" : "Kết luận"}
      </summary>
      <p className="mb-0 mt-2 whitespace-pre-wrap break-words rounded-lg border border-border bg-muted p-3 leading-5 text-muted-foreground [overflow-wrap:anywhere]">
        {item.decisionPreview ||
          "Mở kết quả để xem ghi chú và kết luận đầy đủ."}
      </p>
    </details>
  );
}

export function MyWorkTable({ items }: { items: ExpertWorkItem[] }) {
  return (
    <div className="bg-muted/50 px-3 xl:bg-card xl:px-0">
      <Table className="w-full table-fixed border-separate border-spacing-y-3 xl:border-collapse xl:border-spacing-y-0">
        <TableHeader className="hidden bg-muted xl:table-header-group">
          <TableRow className="border-border hover:bg-transparent">
            <TableHead className="h-11 w-[30%] pl-6 text-ui-caption font-semibold text-muted-foreground">
              Hợp đồng / lần xác minh
            </TableHead>
            <TableHead className="w-[18%] text-ui-caption font-semibold text-muted-foreground">
              Người gửi
            </TableHead>
            <TableHead className="w-[17%] text-ui-caption font-semibold text-muted-foreground">
              Thời gian xử lý
            </TableHead>
            <TableHead className="w-[16%] text-ui-caption font-semibold text-muted-foreground">
              Trạng thái
            </TableHead>
            <TableHead className="w-[19%] pr-6">
              <span className="sr-only">Thao tác</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow
              key={`${item.expertReviewId}:${item.attempt}`}
              data-verification-row={`${item.expertReviewId}:${item.attempt}`}
              className="border-border hover:bg-muted/50"
            >
              <TableCell className="min-w-0 whitespace-normal max-xl:rounded-xl max-xl:border max-xl:border-border max-xl:bg-card max-xl:p-4 xl:py-4 xl:pl-6 xl:pr-5">
                <div>
                  <div className="min-w-0">
                    <h3 className="m-0 break-words text-ui font-semibold leading-6 text-foreground [overflow-wrap:anywhere]">
                      {item.title}
                    </h3>
                    <p className="mb-0 mt-0.5 text-ui-caption leading-5 text-muted-foreground">
                      {contractTypeLabels[item.contractType ?? ""] ??
                        "Chưa xác định loại"}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        Lần {item.attempt}
                      </span>
                      {item.historical && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                          <LockKeyhole className="size-3" aria-hidden="true" />
                          Bản lưu chỉ đọc
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <WorkDecision item={item} />
                <div className="mt-4 space-y-3 xl:hidden">
                  <WorkStatus item={item} />
                  <VerificationListPerson
                    name={
                      item.requestedBy?.name ?? "Tài khoản không còn khả dụng"
                    }
                  />
                  <div className="space-y-1 text-ui-caption leading-5 text-muted-foreground">
                    <p className="m-0">
                      Nhận:{" "}
                      {verificationDate(item.assignedAt ?? item.requestedAt)}
                    </p>
                    {item.completedAt && (
                      <p className="m-0">
                        Kết thúc: {verificationDate(item.completedAt)}
                      </p>
                    )}
                  </div>
                  <div className="border-t border-border pt-3">
                    <WorkItemAction item={item} />
                  </div>
                </div>
              </TableCell>
              <TableCell className="hidden whitespace-normal py-4 xl:table-cell">
                <VerificationListPerson
                  name={
                    item.requestedBy?.name ?? "Tài khoản không còn khả dụng"
                  }
                />
              </TableCell>
              <TableCell className="hidden whitespace-normal py-4 xl:table-cell">
                <div className="space-y-3">
                  <VerificationListDate
                    value={item.assignedAt ?? item.requestedAt}
                    label="Nhận việc"
                  />
                  {item.completedAt && (
                    <VerificationListDate
                      value={item.completedAt}
                      label="Kết thúc"
                    />
                  )}
                </div>
              </TableCell>
              <TableCell className="hidden whitespace-normal py-4 xl:table-cell">
                <WorkStatus item={item} />
              </TableCell>
              <TableCell className="hidden py-4 pr-6 text-right xl:table-cell">
                <WorkItemAction item={item} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
