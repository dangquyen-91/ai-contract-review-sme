import { apiClient, apiRequest } from "@/lib/api/client";
import type { PolicyRuleInput, ReviewPolicy, ReviewPolicyHistory, ReviewPolicyHistoryEvent, ReviewPolicyOptions } from "@/types/review-policy";

export const reviewPolicyApi = {
  get(orgId: string, signal?: AbortSignal) {
    return apiRequest<ReviewPolicy>({ url: `/organizations/${orgId}/review-policy`, signal });
  },
  options(orgId: string, signal?: AbortSignal) {
    return apiRequest<ReviewPolicyOptions>({ url: `/organizations/${orgId}/review-policy/options`, signal });
  },
  save(orgId: string, input: { revision: number; rules: PolicyRuleInput[] }) {
    return apiRequest<ReviewPolicy>({ url: `/organizations/${orgId}/review-policy`, method: "PUT", data: input });
  },
  async history(orgId: string, page: number, limit: number, signal?: AbortSignal): Promise<ReviewPolicyHistory> {
    const response = await apiClient.get<{ data: ReviewPolicyHistoryEvent[]; meta: Omit<ReviewPolicyHistory, "items"> }>(
      `/organizations/${orgId}/review-policy/history`,
      { params: { page, limit }, signal },
    );
    return { items: response.data.data, ...response.data.meta };
  },
};
