import Link from "next/link";
import { ArrowRight, ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { contractTypeLabels } from "@/config/contract-display";
import { verificationDate } from "@/lib/review/verification-display";
import {
  formatWaitingTime,
  waitingTime,
} from "@/lib/review/verification-overview-stats";
import type { VerificationQueueItem } from "@/types/verification-workspace";
import { VerificationWorkspaceLink } from "./verification-workspace-link";

function personName(value: VerificationQueueItem["requestedBy"]) {
  return typeof value === "object" ? value?.name : undefined;
}

/** "Pick up where you left off" plus the overdue-queue warning. */
export function VerificationOverviewHero({
  current,
  overdue,
  now,
  pending,
  failed = false,
}: {
  /** The in-progress request this expert took first, if any. */
  current?: VerificationQueueItem;
  /** Waiting requests older than 24 hours, oldest first. */
  overdue: VerificationQueueItem[];
  now: number;
  pending: boolean;
  /** The in-progress list could not be loaded, so "nothing in progress" is unknown. */
  failed?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <ContinueCard current={current} pending={pending} failed={failed} />
      <OverdueCard overdue={overdue} now={now} pending={pending} />
    </div>
  );
}

function ContinueCard({
  current,
  pending,
  failed,
}: {
  current?: VerificationQueueItem;
  pending: boolean;
  failed: boolean;
}) {
  const details = current
    ? [
        contractTypeLabels[current.contractId?.type ?? ""] ?? "Chưa xác định loại",
        personName(current.requestedBy),
        current.assignedAt ? `nhận ${verificationDate(current.assignedAt)}` : undefined,
      ].filter(Boolean)
    : [];
  return (
    <section
      aria-labelledby="verification-continue-title"
      className="flex min-w-0 flex-col gap-4 rounded-2xl border border-[#dbe5f4] bg-[linear-gradient(115deg,#f9fbff_10%,#edf4ff_70%,#e3edff)] px-5 py-5 sm:flex-row sm:items-center sm:px-6"
    >
      <span className="hidden size-12 shrink-0 place-items-center rounded-xl bg-white text-primary shadow-[0_8px_18px_-14px_#284d80] sm:grid">
        <ClipboardCheck className="size-6" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-ui-caption font-bold uppercase tracking-[0.08em] text-primary">
          Tiếp tục nơi bạn dừng lại
        </p>
        {pending ? (
          <div
            role="status"
            aria-label="Đang tải công việc"
            className="mt-2 h-6 w-2/3 animate-pulse rounded bg-white/80 motion-reduce:animate-none"
          />
        ) : current ? (
          <>
            <h2
              id="verification-continue-title"
              className="mb-0 mt-1.5 break-words text-ui-card font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]"
            >
              {current.contractId?.title || "Hợp đồng không còn khả dụng"}
            </h2>
            <p className="mb-0 mt-1 text-ui-meta text-muted-foreground">
              {details.join(" · ")}
            </p>
          </>
        ) : (
          <>
            <h2
              id="verification-continue-title"
              className="mb-0 mt-1.5 text-ui-card font-semibold tracking-tight text-foreground"
            >
              {failed
                ? "Chưa tải được công việc đang xử lý"
                : "Bạn chưa có yêu cầu đang xử lý"}
            </h2>
            <p className="mb-0 mt-1 text-ui-meta text-muted-foreground">
              {failed
                ? "Thử tải lại danh sách “Tiếp tục công việc” bên dưới."
                : "Chọn một yêu cầu trong hàng chờ để bắt đầu xác minh."}
            </p>
          </>
        )}
      </div>
      {!pending &&
        (current?.contractId ? (
          <Button asChild className="shrink-0">
            <VerificationWorkspaceLink href={`/expert-verification/${current.reviewId}`}>
              Tiếp tục xác minh
              <ArrowRight aria-hidden="true" />
            </VerificationWorkspaceLink>
          </Button>
        ) : (
          <Button asChild variant="outline" className="shrink-0">
            <Link href="/expert-verification?status=requested">
              Mở hàng chờ
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        ))}
    </section>
  );
}

function OverdueCard({
  overdue,
  now,
  pending,
}: {
  overdue: VerificationQueueItem[];
  now: number;
  pending: boolean;
}) {
  const oldest = overdue[0];
  const waited = oldest ? waitingTime(oldest, now) : null;
  if (pending) {
    return (
      <div
        role="status"
        aria-label="Đang tải hàng chờ"
        className="min-h-28 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none"
      />
    );
  }
  if (!oldest) {
    return (
      <section
        aria-label="Hàng chờ quá hạn"
        className="flex min-w-0 flex-col justify-center gap-1 rounded-2xl border border-border bg-card px-5 py-5"
      >
        <p className="m-0 text-ui font-semibold text-foreground">
          Không có yêu cầu chờ quá 24 giờ
        </p>
        <p className="m-0 text-ui-meta text-muted-foreground">
          Hàng chờ đang được xử lý đúng hạn.
        </p>
      </section>
    );
  }
  return (
    <section
      aria-label="Hàng chờ quá hạn"
      className="flex min-w-0 flex-col justify-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-5"
    >
      <div className="min-w-0">
        <p className="m-0 text-ui font-semibold text-amber-900">
          {overdue.length.toLocaleString("vi-VN")} yêu cầu chờ quá 24 giờ
        </p>
        <p className="mb-0 mt-1 break-words text-ui-meta text-amber-800 [overflow-wrap:anywhere]">
          Lâu nhất: {oldest.contractId?.title || "Hợp đồng không còn khả dụng"}
          {waited !== null ? ` · đã chờ ${formatWaitingTime(waited)}` : ""}
        </p>
      </div>
      {oldest.contractId && (
        <Button asChild size="sm" className="w-fit">
          <VerificationWorkspaceLink href={`/expert-verification/${oldest.reviewId}`}>
            Xem yêu cầu cũ nhất
          </VerificationWorkspaceLink>
        </Button>
      )}
    </section>
  );
}
