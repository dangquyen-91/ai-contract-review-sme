"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useRequestFeedback } from "@/hooks/expert-consultation/use-expert-feedback";
import { FEEDBACK_COMMENT_MAX, LOW_RATING_MAX, feedbackProblem, ratingLabels } from "@/lib/expert-consultation/feedback";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { ExpertFeedback } from "@/types/expert-feedback";
import { RatingInput, RatingStars } from "./rating-stars";

/** Under a finished conversation: the requester rates the expert, or reads and edits the rating. */
export function ExpertRatingPanel({ reviewId, attempt }: { reviewId: string; attempt: number }) {
  const { query, save } = useRequestFeedback(reviewId, attempt);
  const [editing, setEditing] = useState(false);
  if (query.isPending) return <p role="status" className="m-0 border-t border-slate-200 p-4 text-ui-meta text-slate-600 sm:px-6">Đang tải đánh giá…</p>;
  if (!query.data) {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4 text-ui-meta text-slate-700 sm:px-6">
        <span>Chưa tải được phần đánh giá.</span>
        <Button variant="outline" size="sm" loading={query.isFetching} onClick={() => { void query.refetch(); }}>Thử lại</Button>
      </div>
    );
  }
  const { feedback, canRate, editableUntil } = query.data;
  if (feedback && (!editing || !canRate)) {
    return (
      <section aria-label="Đánh giá của bạn" className="shrink-0 border-t border-slate-200 bg-white p-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="m-0 flex flex-wrap items-center gap-2 text-ui font-semibold">
            Bạn đã đánh giá {feedback.rating} sao <RatingStars rating={feedback.rating} />
          </p>
          {canRate && <Button variant="outline" size="sm" onClick={() => { save.reset(); setEditing(true); }}>Sửa</Button>}
        </div>
        {feedback.comment && <p className="mb-0 mt-1.5 max-h-24 overflow-y-auto whitespace-pre-wrap text-ui-meta leading-6 text-slate-700 [overflow-wrap:anywhere]">{feedback.comment}</p>}
        <p className="mb-0 mt-1 text-ui-caption text-slate-500">
          {canRate ? `Có thể sửa đến ${formatVietnamDateTime(editableUntil)}.` : "Đã hết thời gian sửa đánh giá."}
        </p>
      </section>
    );
  }
  if (!canRate) return null;
  return (
    <RatingForm
      key={feedback?.id ?? "new"}
      feedback={feedback}
      saving={save.isPending}
      error={save.error?.message}
      onCancel={feedback ? () => setEditing(false) : undefined}
      onSubmit={(input) => save.mutate(input, { onSuccess: () => setEditing(false) })}
    />
  );
}

function RatingForm({ feedback, saving, error, onCancel, onSubmit }: {
  feedback: ExpertFeedback | null;
  saving: boolean;
  error?: string;
  onCancel?: () => void;
  onSubmit: (input: { rating: number; comment?: string }) => void;
}) {
  const id = useId();
  const [rating, setRating] = useState(feedback?.rating ?? 0);
  const [comment, setComment] = useState(feedback?.comment ?? "");
  const [submitted, setSubmitted] = useState(false);
  const problem = feedbackProblem(rating, comment);
  const message = (submitted && problem) || error;
  return (
    <form
      aria-label="Đánh giá chuyên gia"
      className="shrink-0 space-y-2 border-t border-slate-200 bg-white p-4 sm:px-6"
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (problem || saving) return;
        const text = comment.trim();
        onSubmit({ rating, ...(text ? { comment: text } : {}) });
      }}
    >
      <fieldset className="m-0 border-0 p-0">
        <legend className="p-0 text-ui font-semibold">Bạn hài lòng với chuyên gia ở mức nào?</legend>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <RatingInput name={`${id}-rating`} value={rating} onChange={setRating} disabled={saving} />
          <span className="text-ui-meta text-slate-600">{ratingLabels[rating]}</span>
        </div>
      </fieldset>
      <label htmlFor={`${id}-comment`} className="block text-ui-meta font-medium">
        {rating > 0 && rating <= LOW_RATING_MAX ? "Lý do (bắt buộc)" : "Nhận xét (không bắt buộc)"}
      </label>
      <textarea
        id={`${id}-comment`}
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        maxLength={FEEDBACK_COMMENT_MAX}
        rows={2}
        readOnly={saving}
        aria-describedby={`${id}-help`}
        placeholder="Ví dụ: Chuyên gia giải thích rõ điều khoản phạt vi phạm."
        className="block max-h-28 min-h-16 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2 text-ui leading-6 text-slate-900 outline-none placeholder:text-slate-500 focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-200"
      />
      {message && <p role="alert" className="m-0 text-ui-meta leading-5 text-rose-800">{message}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${id}-help`} className="m-0 max-w-sm text-ui-caption leading-5 text-slate-600">
          Chuyên gia và quản lý LawScan sẽ thấy đánh giá này. Không ghi thông tin nhạy cảm của hợp đồng.
        </p>
        <div className="flex gap-2">
          {onCancel && <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={onCancel}>Hủy</Button>}
          <Button type="submit" size="sm" loading={saving}>{feedback ? "Lưu thay đổi" : "Gửi đánh giá"}</Button>
        </div>
      </div>
    </form>
  );
}
