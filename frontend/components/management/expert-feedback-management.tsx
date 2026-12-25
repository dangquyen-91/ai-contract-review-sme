"use client";

import { useEffect, useState } from "react";
import { MessageSquareText, RefreshCw, Star } from "lucide-react";
import { RatingStars } from "@/components/expert-consultation/rating-stars";
import { ListPagination } from "@/components/management/list-pagination";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useExpertRatings, useManagedFeedback } from "@/hooks/expert-consultation/use-expert-feedback";
import { usePaginationPage } from "@/hooks/shared/use-pagination-page";
import { LOW_RATING_MAX, feedbackPeriods, feedbackRatingOptions, feedbackResultLabels, formatAverageRating } from "@/lib/expert-consultation/feedback";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { ExpertRating, ManagedFeedbackFilters } from "@/types/expert-feedback";
import styles from "@/styles/user_management/user-management.module.css";

const PAGE_SIZE = 10;
const noFilters = { expertId: "", rating: "" } as const;

/** Manager: how satisfied requesters are with each expert, and the comments behind the numbers. */
export function ExpertFeedbackManagement() {
  const [page, setPage] = usePaginationPage();
  const [filters, setFilters] = useState<ManagedFeedbackFilters>({ period: "month", ...noFilters });
  const experts = useExpertRatings(filters.period);
  const list = useManagedFeedback(page, PAGE_SIZE, filters);
  const refreshing = experts.isFetching || list.isFetching;
  const applyFilters = (change: Partial<ManagedFeedbackFilters>) => {
    setFilters((current) => ({ ...current, ...change }));
    void setPage(1);
  };

  useEffect(() => {
    if (list.data && page > list.data.totalPages) void setPage(list.data.totalPages);
  }, [list.data, page, setPage]);

  return (
    <div className="grid min-w-0 gap-8">
      <section className={styles.workspace} aria-label="Điểm đánh giá theo chuyên gia">
        <header className={styles.heading}>
          <div className={styles.headingCopy}>
            <span className={styles.headingIcon}><Star size={20} aria-hidden="true" /></span>
            <div>
              <h2>Theo chuyên gia</h2>
              <p>Điểm đo mức độ hài lòng của khách, không phải độ chính xác pháp lý.</p>
            </div>
          </div>
          <div className={styles.filters}>
            <NativeSelect aria-label="Kỳ thống kê" value={filters.period} onChange={(event) => applyFilters({ period: event.target.value as ManagedFeedbackFilters["period"] })}>
              {feedbackPeriods.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </NativeSelect>
            <Button
              size="icon-sm" variant="ghost" aria-label="Tải lại đánh giá" title="Tải lại đánh giá" className={styles.refresh}
              disabled={refreshing} onClick={() => { void experts.refetch(); void list.refetch(); }}
            >
              <RefreshCw className={refreshing ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden="true" />
            </Button>
          </div>
        </header>
        <div className={styles.panel}>
          {experts.isPending ? <Loading /> : experts.isError ? <LoadError message={experts.error.message} onRetry={() => void experts.refetch()} /> : (
            <ExpertTable
              experts={experts.data} busy={experts.isFetching} selected={filters.expertId}
              onSelect={(expertId, rating) => applyFilters({ expertId, rating: rating ?? "" })}
            />
          )}
        </div>
      </section>

      <section className={styles.workspace} aria-label="Nhận xét của khách hàng">
        <header className={styles.heading}>
          <div className={styles.headingCopy}>
            <span className={styles.headingIcon}><MessageSquareText size={20} aria-hidden="true" /></span>
            <div>
              <h2>Nhận xét <span className={styles.count}>{list.data ? list.data.total.toLocaleString("vi-VN") : "—"}</span></h2>
              <p>Nội dung cuộc trao đổi giữa khách và chuyên gia không hiển thị ở đây.</p>
            </div>
          </div>
        </header>
        <div className={styles.panel}>
          <div className={styles.toolbar}>
            <div className={styles.filters}>
              <NativeSelect aria-label="Lọc theo chuyên gia" value={filters.expertId} onChange={(event) => applyFilters({ expertId: event.target.value })}>
                <option value="">Tất cả chuyên gia</option>
                {experts.data?.map((expert) => <option key={expert.id} value={expert.id}>{expert.name}</option>)}
              </NativeSelect>
              <NativeSelect aria-label="Lọc theo số sao" value={filters.rating} onChange={(event) => applyFilters({ rating: event.target.value as ManagedFeedbackFilters["rating"] })}>
                <option value="">Tất cả số sao</option>
                {feedbackRatingOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </NativeSelect>
              {(filters.expertId || filters.rating) && <Button size="sm" variant="ghost" onClick={() => applyFilters(noFilters)}>Xóa bộ lọc</Button>}
            </div>
          </div>
          {list.isPending ? <Loading /> : list.isError ? <LoadError message={list.error.message} onRetry={() => void list.refetch()} /> : (
            <div aria-busy={list.isFetching}>
              <Table className="min-w-[860px]">
                <caption className="sr-only">Đánh giá, nhận xét, chuyên gia, người gửi, kết quả xác minh và thời gian</caption>
                <TableHeader>
                  <TableRow>{["Đánh giá", "Nhận xét", "Chuyên gia", "Người gửi", "Kết quả", "Thời gian"].map((label) => <TableHead scope="col" key={label}>{label}</TableHead>)}</TableRow>
                </TableHeader>
                <TableBody>
                  {list.data.items.map((item) => (
                    <TableRow key={item.id} className={item.rating <= LOW_RATING_MAX ? "bg-red-50/50" : ""}>
                      <TableCell><RatingStars rating={item.rating} /></TableCell>
                      <TableCell className="min-w-[260px] whitespace-pre-wrap leading-6 [overflow-wrap:anywhere]">
                        {item.comment ?? <span className="text-slate-500">Không có nhận xét.</span>}
                      </TableCell>
                      <TableCell className="font-medium">{item.expert.name}</TableCell>
                      <TableCell>{item.requesterName}</TableCell>
                      <TableCell className="whitespace-nowrap">{feedbackResultLabels[item.result]}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatVietnamDateTime(item.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {list.data.items.length === 0 && <div role="status" className={styles.empty}><h3>Chưa có đánh giá phù hợp</h3><p>Thử chọn kỳ thống kê dài hơn hoặc xóa bộ lọc.</p></div>}
              <ListPagination
                page={page} total={list.data.total} limit={list.data.limit} totalPages={list.data.totalPages} busy={list.isFetching}
                unit="đánh giá" label="Phân trang đánh giá" onPageChange={(next) => void setPage(next)}
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function ExpertTable({ experts, busy, selected, onSelect }: {
  experts: ExpertRating[];
  busy: boolean;
  selected: string;
  onSelect: (expertId: string, rating?: "low") => void;
}) {
  if (!experts.length) return <div role="status" className={styles.empty}><h3>Chưa có tài khoản chuyên gia.</h3></div>;
  return (
    <Table className="min-w-[720px]" aria-busy={busy}>
      <caption className="sr-only">Điểm trung bình, số lượt đánh giá và số đánh giá 1–2 sao của từng chuyên gia</caption>
      <TableHeader>
        <TableRow>{["Chuyên gia", "Điểm trung bình", "Số lượt", "1–2 sao", "Thao tác"].map((label) => <TableHead scope="col" key={label}>{label}</TableHead>)}</TableRow>
      </TableHeader>
      <TableBody>
        {experts.map((expert) => (
          <TableRow key={expert.id} className={expert.id === selected ? "bg-blue-50/60" : ""}>
            <TableCell><span className="block font-medium">{expert.name}</span><span className="text-xs text-slate-500">{expert.email}</span></TableCell>
            <TableCell className="tabular-nums">
              {expert.count ? <><strong className="font-semibold">{formatAverageRating(expert.average)}</strong> / 5</> : <span className="text-slate-500">Chưa có đánh giá</span>}
            </TableCell>
            <TableCell className="tabular-nums">{expert.count.toLocaleString("vi-VN")}</TableCell>
            <TableCell className="tabular-nums">
              {expert.lowCount ? (
                <Button size="sm" variant="ghost" className="text-red-700" aria-label={`Xem ${expert.lowCount} đánh giá 1–2 sao của ${expert.name}`} onClick={() => onSelect(expert.id, "low")}>
                  {expert.lowCount.toLocaleString("vi-VN")}
                </Button>
              ) : "0"}
            </TableCell>
            <TableCell><Button size="sm" variant="outline" disabled={!expert.count} onClick={() => onSelect(expert.id)}>Xem nhận xét</Button></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Loading() {
  return <p role="status" className="px-6 py-12 text-center text-sm text-slate-500">Đang tải đánh giá…</p>;
}

function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="grid justify-items-center gap-3 px-6 py-12 text-center text-sm">
      <p>{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>Thử lại</Button>
    </div>
  );
}
