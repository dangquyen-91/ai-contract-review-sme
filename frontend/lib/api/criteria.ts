import { apiRequest } from "@/lib/api/client";
import type { CriteriaScope, ReviewCriteria } from "@/types/criteria";

export const criteriaApi = {
  review(reviewId: string, signal?: AbortSignal) {
    return apiRequest<ReviewCriteria>({ url: `/reviews/${reviewId}/criteria`, signal });
  },
  scope(contractId: string, signal?: AbortSignal) {
    return apiRequest<CriteriaScope>({ url: `/contracts/${contractId}/review-scope`, signal });
  },
  contractType(code: string, filters: { party?: string; industry?: string }, signal?: AbortSignal) {
    return apiRequest<CriteriaScope>({ url: `/contract-profiles/${code}/criteria`, params: filters, signal });
  },
};
