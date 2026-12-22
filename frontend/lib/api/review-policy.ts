import { apiRequest } from "@/lib/api/client";
import type { PolicyRuleInput, ReviewPolicy, ReviewPolicyOptions } from "@/types/review-policy";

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
};
