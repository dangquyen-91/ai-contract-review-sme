"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVerificationQueueList } from "@/hooks/expert-verification/use-verification-queue-list";
import { useRestoreVerificationList } from "@/hooks/expert-verification/use-verification-list-navigation";
import { VerificationQueueFilters } from "./verification-queue-filters";
import { VerificationQueueTable } from "./verification-queue-table";
import { VerificationQueueStatus } from "./verification-queue-status";
import { VerificationQueueMetrics } from "./verification-queue-metrics";
import { VerificationListPagination } from "./verification-list-pagination";
import {
  VerificationDataError,
  VerificationEmptyState,
  VerificationListSkeleton,
  VerificationUpdatedAt,
} from "./verification-data-state";
import type { VerificationQueueFilter } from "@/types/verification-workspace";

export function VerificationQueue({
  initialFilter = "all",
}: {
  initialFilter?: VerificationQueueFilter;
}) {
  const controller = useVerificationQueueList(initialFilter);
  const { query, rows, filter } = controller;
  useRestoreVerificationList(Boolean(query.data && !query.isFetching));
  return (
    <section className="space-y-5 text-foreground">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <p className="m-0 text-ui-caption font-bold uppercase tracking-[0.08em] text-primary">
            Không gian chuyên gia
          </p>
          <h1 className="mb-0 mt-2 text-[clamp(24px,2.2vw,28px)] font-semibold leading-tight tracking-tight">
            Yêu cầu xác minh
          </h1>
          <p className="mb-0 mt-1.5 text-ui leading-6 text-muted-foreground">
            Tiếp nhận hợp đồng, đối chiếu kết quả AI và theo dõi công việc xác
            minh của bạn.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetching}
          onClick={() => {
            void query.refetch();
          }}
        >
          <RefreshCw
            className={
              query.isFetching ? "animate-spin motion-reduce:animate-none" : ""
            }
            aria-hidden="true"
          />
          Làm mới
        </Button>
      </header>
      <VerificationQueueMetrics />
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h2 className="m-0 flex items-center gap-2 text-ui-section font-semibold">
              Danh sách yêu cầu
              {query.data && (
                <span className="rounded-md border border-primary/15 bg-accent px-2 py-0.5 text-ui-caption font-semibold tabular-nums text-primary">
                  {controller.total}
                  <span className="sr-only"> yêu cầu phù hợp</span>
                </span>
              )}
            </h2>
          </div>
          <p className="m-0 flex items-center gap-2 text-ui-caption text-muted-foreground">
            <span
              className={`size-1.5 rounded-full ${query.isError ? "bg-amber-500" : "bg-emerald-600"}`}
              aria-hidden="true"
            />
            {query.isError ? "Chưa thể cập nhật" : "Tự cập nhật mỗi 15 giây"}
          </p>
        </div>
        <div className="border-b border-border px-5 py-3 sm:px-6">
          <VerificationQueueStatus
            value={controller.status}
            onChange={(value) => {
              void controller.setStatus(value);
            }}
          />
        </div>
        <VerificationQueueFilters
          key={filter.queueSearch}
          controller={controller}
        />
        {query.isError && (
          <VerificationDataError
            error={query.error}
            stale={Boolean(query.data)}
            refreshing={query.isFetching}
            onRetry={() => {
              void query.refetch();
            }}
          />
        )}
        <div aria-busy={query.isFetching}>
          {query.isPending ? (
            <VerificationListSkeleton />
          ) : rows.length ? (
            <VerificationQueueTable items={rows} now={query.dataUpdatedAt} />
          ) : (
            !query.isError && (
              <VerificationEmptyState
                title="Chưa có yêu cầu phù hợp"
                description="Thử thay đổi bộ lọc. Yêu cầu mới sẽ tự cập nhật khi có người gửi."
              />
            )
          )}
        </div>
        <footer className="border-t border-border bg-muted/50">
          {query.data && (
            <VerificationListPagination
              total={controller.total}
              page={controller.page}
              pages={controller.pages}
              limit={controller.pageSize}
              label="Phân trang yêu cầu xác minh"
              unit="yêu cầu đã tải phù hợp"
              disabled={query.isFetching}
              onPage={controller.setPage}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-border px-5 py-3 sm:px-6">
            <p className="m-0 text-ui-caption leading-5 text-muted-foreground">
              {query.data && `${query.data.length} yêu cầu đã tải · `}
              Tối đa 100 yêu cầu mỗi nhóm.
            </p>
            <VerificationUpdatedAt
              time={query.dataUpdatedAt}
              refreshing={query.isFetching}
              stale={query.isError}
            />
          </div>
        </footer>
      </div>
    </section>
  );
}
