export type FeedbackPeriod = "all" | "week" | "month" | "quarter" | "year";
export type FeedbackResult = "approved" | "returned";
export type ExpertFeedback = {
  id: string;
  attempt: number;
  rating: number;
  comment: string | null;
  /** How the expert finished the rated verification. */
  result: FeedbackResult;
  createdAt: string;
  updatedAt: string;
};
/** The requester's view of one verification attempt. */
export type ExpertFeedbackState = {
  attempt: number;
  canRate: boolean;
  editableUntil: string | null;
  feedback: ExpertFeedback | null;
};
export type SaveExpertFeedback = { attempt: number; rating: number; comment?: string };
export type RatingSummary = { average: number | null; count: number; lowCount: number };
export type ExpertRating = RatingSummary & { id: string; name: string; email: string };
export type ManagedFeedback = ExpertFeedback & { expert: { id: string; name: string }; requesterName: string };
export type ManagedFeedbackRating = "low" | "1" | "2" | "3" | "4" | "5";
export type ManagedFeedbackFilters = { period: FeedbackPeriod; expertId: string; rating: ManagedFeedbackRating | "" };
export type FeedbackPage<T> = { items: T[]; page: number; limit: number; total: number; totalPages: number };
export type OwnFeedbackPage = FeedbackPage<ExpertFeedback> & { summary: RatingSummary };
