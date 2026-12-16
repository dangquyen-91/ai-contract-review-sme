import { apiClient, apiRequest } from "@/lib/api/client";
import type { CreateOrganizationInput, Organization, OrganizationListFilters, OrganizationListResult, ReviewVerificationInput, VietnamAddressDirectory } from "@/types/organization";

export const organizationsApi = {
  addressOptions: () => apiRequest<VietnamAddressDirectory>({ url: '/organizations/address-options' }),
  async list(page = 1, limit = 20, signal?: AbortSignal, filters: OrganizationListFilters = {}): Promise<OrganizationListResult> {
    const response = await apiClient.get<{
      data: Organization[];
      meta: Omit<OrganizationListResult, "items">;
    }>("/organizations", { params: { page, limit, ...filters }, signal });
    return { items: response.data.data, ...response.data.meta };
  },
  update(id: string, input: Partial<CreateOrganizationInput>) {
    return apiRequest<Organization>({ url: `/organizations/${id}`, method: "PATCH", data: input });
  },
  updateIndustry(id: string, industry: string) {
    return apiRequest<Organization>({ url: `/organizations/${id}`, method: "PATCH", data: { industry } });
  },
  submitVerification(id: string, file: File) {
    const data = new FormData();
    data.append("file", file);
    return apiRequest<Organization>({ url: `/organizations/${id}/verification`, method: "POST", data, timeout: 60_000 });
  },
  reviewVerification(id: string, input: ReviewVerificationInput) {
    return apiRequest<Organization>({ url: `/organizations/${id}/verification`, method: "PATCH", data: input });
  },
  releaseTaxCode(id: string, input: { taxCode: string; reason: string }) {
    return apiRequest<Organization>({ url: `/organizations/${id}/tax-code/release`, method: "POST", data: input });
  },
  remove(id: string) {
    return apiRequest<void>({ url: `/organizations/${id}`, method: "DELETE" });
  },
  create(input: CreateOrganizationInput) {
    return apiRequest<Organization>({
      url: "/organizations",
      method: "POST",
      data: input,
    });
  },
};
