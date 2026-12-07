"use client";

import Link from "next/link";
import { BriefcaseBusiness, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MyWorkFilters } from "./my-work-filters";
import { MyWorkTable } from "./my-work-table";
import { MyWorkStatus } from "./my-work-status";
import { VerificationListPagination } from "./verification-list-pagination";
import { useMyVerifications } from "@/hooks/expert-verification/use-my-verifications";
import {
  VerificationDataError,
  VerificationEmptyState,
  VerificationListSkeleton,
  VerificationUpdatedAt,
} from "./verification-data-state";
import { routes } from "@/config/routes";
import { useRestoreVerificationList } from "@/hooks/expert-verification/use-verification-list-navigation";

export function VerificationMyWork() {
  const controller = useMyVerifications();
  const { filter, query, setPage } = controller;
  const data = query.data;
  useRestoreVerificationList(Boolean(data && !query.isFetching));
  return (
    <section className="space-y-5 text-foreground">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <p className="m-0 text-ui-caption font-bold uppercase tracking-[0.08em] text-primary">
            Không gian chuyên gia
          </p>
          <h1 className="mb-0 mt-2 text-[clamp(24px,2.2vw,28px)] font-semibold leading-tight tracking-tight">
            Công việc của tôi
          </h1>
          <p className="mb-0 mt-1.5 text-ui leading-6 text-muted-foreground">
            Tiếp tục công việc đang xử lý và xem lại kết quả từng lần xác minh
            của bạn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            asChild
            variant="ghost"
            size="sm"
          >
            <Link href={routes.expertVerification}>
              <BriefcaseBusiness className="size-4" aria-hidden="true" />
              Tiếp nhận yêu cầu
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={query.isFetching}
            onClick={() => {
              void query.refetch();
            }}
          >
            <RefreshCw
              aria-hidden="true"
              className={
                query.isFetching
                  ? "animate-spin motion-reduce:animate-none"
                  : ""
              }
            />
            Làm mới
          </Button>
        </div>
      </header>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
          <h2 className="m-0 flex items-center gap-2 text-ui-section font-semibold">
            Danh sách công việc
            {data && (
              <span className="rounded-md border border-primary/15 bg-accent px-2 py-0.5 text-ui-caption font-semibold tabular-nums text-primary">
                {data.total}
                <span className="sr-only"> lần xác minh phù hợp</span>
              </span>
            )}
          </h2>
          <p className="m-0 text-ui-caption text-muted-foreground">
            Mỗi lần xác minh được lưu riêng
          </p>
        </div>
        <div className="border-b border-border px-5 py-3 sm:px-6">
          <MyWorkStatus
            value={filter.status}
            onChange={(status) => controller.applyFilters({ status })}
          />
        </div>
        <MyWorkFilters
          key={`${filter.search}:${filter.type}:${filter.from}:${filter.to}`}
          controller={controller}
        />
        {query.isError && (
          <VerificationDataError
            error={query.error}
            stale={Boolean(data)}
            refreshing={query.isFetching}
            onRetry={() => {
              void query.refetch();
            }}
          />
        )}
        <div aria-busy={query.isFetching}>
          {query.isPending ? (
            <VerificationListSkeleton />
          ) : data?.items.length ? (
            <MyWorkTable items={data.items} />
          ) : (
            !query.isError && (
              <VerificationEmptyState
                title={
                  filter.status === "in_progress"
                    ? "Bạn chưa có công việc đang xử lý"
                    : "Chưa có công việc phù hợp"
                }
                description="Thử đổi bộ lọc hoặc vào hàng đợi để tiếp nhận yêu cầu mới."
              >
                <Button asChild variant="outline" size="sm">
                  <Link href={routes.expertVerification}>
                    Xem yêu cầu xác minh
                  </Link>
                </Button>
              </VerificationEmptyState>
            )
          )}
        </div>
        {data && (
          <footer className="border-t border-border bg-muted/50">
            <VerificationListPagination
              total={data.total}
              page={data.page}
              pages={data.pages}
              limit={data.limit}
              label="Phân trang công việc"
              unit="lần xác minh"
              disabled={query.isFetching}
              onPage={setPage}
            />
          </footer>
        )}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3 text-ui-caption leading-5 text-muted-foreground">
        <p className="m-0 max-w-2xl">
          Bản lưu đã kết thúc chỉ để xem lại. Bạn có thể tiếp nhận công việc mới
          trong “Yêu cầu xác minh”.
        </p>
        <VerificationUpdatedAt
          time={query.dataUpdatedAt}
          refreshing={query.isFetching}
          stale={query.isError}
        />
      </div>
    </section>
  );
}
