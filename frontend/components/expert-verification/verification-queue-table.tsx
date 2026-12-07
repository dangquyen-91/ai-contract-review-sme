import { ArrowRight, MessageSquareText } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { VerificationWorkspaceLink } from "./verification-workspace-link";
import { VerificationListPerson } from "./verification-list-meta";
import {
  verificationDate,
  verificationStatuses,
} from "@/lib/review/verification-display";
import {
  OVERDUE_AFTER_MS,
  formatWaitingTime,
  waitingTime,
  waitingTone,
} from "@/lib/review/verification-overview-stats";
import { contractTypeLabels } from "@/config/contract-display";
import type { VerificationQueueItem } from "@/types/verification-workspace";

function Action({ item }: { item: VerificationQueueItem }) {
  if (!item.contractId) {
    return (
      <span className="text-ui-meta text-muted-foreground">
        Không còn khả dụng
      </span>
    );
  }
  const continuing = item.status === "in_progress";
  return (
    <Button
      asChild
      size="sm"
      variant={continuing ? "default" : "outline"}
      className="w-full xl:w-auto"
    >
      <VerificationWorkspaceLink href={`/expert-verification/${item.reviewId}`}>
        {continuing ? "Tiếp tục kiểm tra" : "Xem yêu cầu"}
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </VerificationWorkspaceLink>
    </Button>
  );
}

function Status({ item }: { item: VerificationQueueItem }) {
  const label =
    item.status === "requested"
      ? "Chờ tiếp nhận"
      : item.status === "in_progress"
        ? "Đang kiểm tra"
        : verificationStatuses[item.status].label;
  return (
    <Badge
      variant={item.status === "requested" ? "warning" : "info"}
      title={verificationStatuses[item.status].label}
    >
      {label}
    </Badge>
  );
}

/** How long a request has waited, as a coloured badge, with the send time below. */
function Waited({ item, now }: { item: VerificationQueueItem; now: number }) {
  const waited = waitingTime(item, now);
  if (waited === null) {
    return (
      <span className="text-ui-caption text-muted-foreground">
        Chưa có thời gian
      </span>
    );
  }
  return (
    <div className="grid justify-items-start gap-1">
      <Badge
        variant={item.status === "requested" ? waitingTone(waited) : "neutral"}
        className="tabular-nums"
      >
        {formatWaitingTime(waited)}
      </Badge>
      <time
        dateTime={item.requestedAt}
        className="text-ui-caption tabular-nums text-muted-foreground"
      >
        Gửi {verificationDate(item.requestedAt)}
      </time>
    </div>
  );
}

function RequestNote({ note }: { note?: string }) {
  if (!note) {
    return (
      <p className="m-0 text-ui-caption text-muted-foreground/80">
        Không kèm ghi chú
      </p>
    );
  }
  return (
    <details className="text-ui-caption">
      <summary className="cursor-pointer rounded-sm font-medium leading-5 text-primary focus-visible:outline-2 focus-visible:outline-ring">
        <MessageSquareText
          className="mr-1 inline size-3.5 align-[-2px]"
          aria-hidden="true"
        />
        Ghi chú ưu tiên
      </summary>
      <p className="mb-0 mt-2 whitespace-pre-wrap break-words rounded-lg border border-border bg-muted p-3 leading-5 text-muted-foreground [overflow-wrap:anywhere]">
        {note}
      </p>
    </details>
  );
}

export function VerificationQueueTable({
  items,
  now,
}: {
  items: VerificationQueueItem[];
  /** When the list was loaded; wait times are measured from it. */
  now: number;
}) {
  return (
    <div className="bg-muted/50 px-3 xl:bg-card xl:px-0">
      <Table className="w-full table-fixed border-separate border-spacing-y-3 xl:border-collapse xl:border-spacing-y-0">
        <TableHeader className="hidden bg-muted xl:table-header-group">
          <TableRow className="border-border hover:bg-transparent">
            <TableHead className="h-11 w-[32%] pl-6 text-ui-caption font-semibold text-muted-foreground">
              Hợp đồng
            </TableHead>
            <TableHead className="w-[19%] text-ui-caption font-semibold text-muted-foreground">
              Người gửi
            </TableHead>
            <TableHead className="w-[17%] text-ui-caption font-semibold text-muted-foreground">
              Đã chờ
            </TableHead>
            <TableHead className="w-[14%] text-ui-caption font-semibold text-muted-foreground">
              Trạng thái
            </TableHead>
            <TableHead className="w-[18%] pr-6">
              <span className="sr-only">Thao tác</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const sender =
              typeof item.requestedBy === "object"
                ? item.requestedBy?.name || "Tài khoản không còn khả dụng"
                : "Người gửi";
            const waited = waitingTime(item, now);
            const overdue =
              item.status === "requested" &&
              waited !== null &&
              waited >= OVERDUE_AFTER_MS;
            return (
              <TableRow
                key={item._id}
                data-verification-row={item._id}
                data-overdue={overdue || undefined}
                className="border-border align-top hover:bg-muted/50"
              >
                <TableCell
                  className={cn(
                    "min-w-0 whitespace-normal max-xl:rounded-xl max-xl:border max-xl:border-border max-xl:bg-card max-xl:p-4 xl:py-4 xl:pl-6 xl:pr-5",
                    overdue && "shadow-[inset_3px_0_0_var(--color-destructive)]",
                  )}
                >
                  <h3 className="m-0 break-words text-ui font-semibold leading-6 text-foreground [overflow-wrap:anywhere]">
                    {item.contractId?.title || "Hợp đồng không còn khả dụng"}
                  </h3>
                  <p className="mb-0 mt-0.5 text-ui-caption leading-5 text-muted-foreground">
                    {contractTypeLabels[item.contractId?.type ?? ""] ??
                      "Chưa xác định loại"}
                  </p>
                  <div className="mt-2">
                    <RequestNote note={item.requestNote} />
                  </div>
                  <div className="mt-4 space-y-2 xl:hidden">
                    <div className="flex flex-wrap items-center gap-2">
                      <Status item={item} />
                    </div>
                    <p className="m-0 break-words text-ui-meta text-muted-foreground [overflow-wrap:anywhere]">
                      Người gửi: {sender}
                    </p>
                    <Waited item={item} now={now} />
                  </div>
                  <div className="mt-4 border-t border-border pt-3 xl:hidden">
                    <Action item={item} />
                  </div>
                </TableCell>
                <TableCell className="hidden whitespace-normal py-4 xl:table-cell">
                  <VerificationListPerson name={sender} />
                </TableCell>
                <TableCell className="hidden whitespace-normal py-4 xl:table-cell">
                  <Waited item={item} now={now} />
                </TableCell>
                <TableCell className="hidden whitespace-normal py-4 xl:table-cell">
                  <Status item={item} />
                </TableCell>
                <TableCell className="hidden py-4 pr-6 text-right xl:table-cell">
                  <Action item={item} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
