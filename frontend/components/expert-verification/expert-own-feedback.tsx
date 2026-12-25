"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { RatingStars } from "@/components/expert-consultation/rating-stars";
import { useOwnFeedback } from "@/hooks/expert-consultation/use-expert-feedback";
import { feedbackResultLabels, formatAverageRating } from "@/lib/expert-consultation/feedback";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { FeedbackPeriod } from "@/types/expert-feedback";
import { VerificationListPagination } from "./verification-list-pagination";

const PAGE_SIZE = 5;

/** The expert's average rating and the comments requesters left in the period. Read-only. */
export function ExpertOwnFeedback({ period }: { period: FeedbackPeriod }) {
  const [page, setPage] = useState(1);
  const list = useOwnFeedback(period, page, PAGE_SIZE);
  const summary = list.data?.summary;
  return (
    <section aria-labelledby="own-feedback-title" aria-busy={list.isFetching} className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
        <div>
          <h2 id="own-feedback-title" className="m-0 text-ui-card font-semibold tracking-tight">Đánh giá từ khách hàng</h2>
          <p className="mb-0 mt-1 text-ui-meta text-muted-foreground">Mức độ hài lòng sau mỗi lần xác minh, trong kỳ đã chọn.</p>
        </div>
        {summary && (
          <p className="m-0 text-right">
            <strong className="text-2xl font-semibold tabular-nums">{formatAverageRating(summary.average)}</strong>
            <span className="text-ui-meta text-muted-foreground"> / 5 · {summary.count.toLocaleString("vi-VN")} lượt đánh giá</span>
          </p>
        )}
      </header>
      {list.isPending ? (
        <p role="status" className="m-0 px-6 py-8 text-center text-ui text-muted-foreground">Đang tải đánh giá…</p>
      ) : list.isError ? (
        <div role="alert" className="grid justify-items-center gap-3 px-6 py-8 text-center text-ui">
          <p className="m-0">{list.error.message}</p>
          <Button variant="outline" size="sm" onClick={() => void list.refetch()}>Thử lại</Button>
        </div>
      ) : list.data.total === 0 ? (
        <p role="status" className="m-0 px-6 py-8 text-center text-ui text-muted-foreground">Chưa có đánh giá nào trong kỳ này.</p>
      ) : (
        <>
          <ul className="m-0 list-none divide-y divide-border p-0">
            {list.data.items.map((item) => (
              <li key={item.id} className="px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ui-meta text-muted-foreground">
                  <RatingStars rating={item.rating} />
                  <span>{feedbackResultLabels[item.result]}</span>
                  <time dateTime={item.createdAt}>{formatVietnamDateTime(item.createdAt)}</time>
                </div>
                <p className="mb-0 mt-1.5 whitespace-pre-wrap text-ui leading-6 [overflow-wrap:anywhere]">
                  {item.comment ?? <span className="text-muted-foreground">Không có nhận xét.</span>}
                </p>
              </li>
            ))}
          </ul>
          {list.data.totalPages > 1 && (
            <div className="border-t border-border">
              <VerificationListPagination
                total={list.data.total} page={page} pages={list.data.totalPages} limit={PAGE_SIZE}
                label="Phân trang đánh giá" unit="đánh giá" disabled={list.isFetching} onPage={setPage}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
