import type { FeedbackPeriod, ManagedFeedbackFilters } from "@/types/expert-feedback";

export const expertFeedbackKeys = {
  all: ["expert-feedback"] as const,
  request: (reviewId: string, attempt: number) => ["expert-feedback", "request", reviewId, attempt] as const,
  mine: (period: FeedbackPeriod, page: number) => ["expert-feedback", "mine", period, page] as const,
  experts: (period: FeedbackPeriod) => ["expert-feedback", "experts", period] as const,
  managed: (page: number, limit: number, filters: ManagedFeedbackFilters) =>
    ["expert-feedback", "managed", page, limit, filters] as const,
};
