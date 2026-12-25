import { apiClient, apiRequest } from "@/lib/api/client";
import type {
  ExpertFeedback, ExpertFeedbackState, ExpertRating, FeedbackPeriod, ManagedFeedback, ManagedFeedbackFilters,
  FeedbackPage, OwnFeedbackPage, RatingSummary, SaveExpertFeedback,
} from "@/types/expert-feedback";

type PageMeta = Omit<FeedbackPage<never>, "items">;

export const expertFeedbackApi = {
  get: (reviewId: string, attempt: number, signal?: AbortSignal) =>
    apiRequest<ExpertFeedbackState>({ url: `/reviews/${reviewId}/verification/feedback`, params: { attempt }, signal }),
  save: (reviewId: string, input: SaveExpertFeedback) =>
    apiRequest<ExpertFeedbackState>({ url: `/reviews/${reviewId}/verification/feedback`, method: "PUT", data: input }),
  /** Expert: ratings the signed-in expert received. */
  async mine(period: FeedbackPeriod, page: number, limit: number, signal?: AbortSignal): Promise<OwnFeedbackPage> {
    const { data } = await apiClient.get<{ data: ExpertFeedback[]; meta: PageMeta & { summary: RatingSummary } }>(
      "/expert-feedback/mine", { params: { period, page, limit }, signal },
    );
    return { items: data.data, ...data.meta };
  },
  /** Manager: average rating of every expert. */
  experts: (period: FeedbackPeriod, signal?: AbortSignal) =>
    apiRequest<ExpertRating[]>({ url: "/expert-feedback/experts", params: { period }, signal }),
  /** Manager: individual ratings and comments. */
  async managed(page: number, limit: number, filters: ManagedFeedbackFilters, signal?: AbortSignal): Promise<FeedbackPage<ManagedFeedback>> {
    const { data } = await apiClient.get<{ data: ManagedFeedback[]; meta: PageMeta }>("/expert-feedback", {
      params: { page, limit, period: filters.period, expertId: filters.expertId || undefined, rating: filters.rating || undefined },
      signal,
    });
    return { items: data.data, ...data.meta };
  },
};
