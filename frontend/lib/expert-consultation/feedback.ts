import type { FeedbackPeriod, FeedbackResult, ManagedFeedbackRating } from "@/types/expert-feedback";

export const FEEDBACK_COMMENT_MAX = 1000;
/** Ratings up to this value need a reason, as the backend requires. */
export const LOW_RATING_MAX = 2;

export const ratingLabels = ["", "Rất không hài lòng", "Không hài lòng", "Bình thường", "Hài lòng", "Rất hài lòng"];

export const feedbackPeriods: { value: FeedbackPeriod; label: string }[] = [
  { value: "all", label: "Toàn bộ thời gian" },
  { value: "week", label: "Tuần này" },
  { value: "month", label: "Tháng này" },
  { value: "quarter", label: "Quý này" },
  { value: "year", label: "Năm nay" },
];

export const feedbackRatingOptions: { value: ManagedFeedbackRating; label: string }[] = [
  { value: "low", label: "1–2 sao (cần xem lại)" },
  { value: "5", label: "5 sao" },
  { value: "4", label: "4 sao" },
  { value: "3", label: "3 sao" },
  { value: "2", label: "2 sao" },
  { value: "1", label: "1 sao" },
];

export const feedbackResultLabels: Record<FeedbackResult, string> = { approved: "Đã duyệt", returned: "Đã trả lại" };

/** "4,6", or "—" when nobody has rated yet. */
export function formatAverageRating(average: number | null) {
  return average === null
    ? "—"
    : average.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** The problem to fix before a rating can be sent, or an empty string. */
export function feedbackProblem(rating: number, comment: string) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return "Vui lòng chọn số sao.";
  const text = comment.trim();
  if (rating <= LOW_RATING_MAX && !text) return "Vui lòng cho biết lý do khi chấm 1–2 sao.";
  if (text.length > FEEDBACK_COMMENT_MAX) return "Nhận xét tối đa 1.000 ký tự.";
  if (text.startsWith("enc:v1:")) return "Nhận xét không được bắt đầu bằng mã lưu trữ enc:v1:.";
  return "";
}
