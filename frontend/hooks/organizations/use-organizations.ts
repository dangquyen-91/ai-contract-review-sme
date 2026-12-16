"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { dashboardKeys } from "@/lib/query-keys/dashboard";
import { organizationsApi } from "@/lib/api/organizations";
import type { ApiClientError } from "@/lib/api/client";
import type { CreateOrganizationInput, Organization, OrganizationListFilters, ReviewVerificationInput } from "@/types/organization";

import { organizationKeys, organizationMutationKeys } from "@/lib/query-keys/organizations";

export function useOrganizationsList(page: number, limit = 20, filters: OrganizationListFilters = {}) {
  return useQuery({
    queryKey: organizationKeys.list(page, limit, filters),
    queryFn: ({ signal }) => organizationsApi.list(page, limit, signal, filters),
    retry: false,
  });
}

export function useUpdateOrganization(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<typeof organizationsApi.update>[1]) => organizationsApi.update(id, input),
    onSuccess: () => client.invalidateQueries({ queryKey: dashboardKeys.all }),
  });
}

export function useUpdateOrganizationIndustry(id: string) {
  const client = useQueryClient();
  return useMutation<Organization, ApiClientError, string>({
    mutationFn: (industry) => organizationsApi.updateIndustry(id, industry),
    onSuccess: () => client.invalidateQueries({ queryKey: dashboardKeys.all }),
  });
}

/** The Owner sends the business license. */
export function useSubmitVerification(id: string) {
  const client = useQueryClient();
  return useMutation<Organization, ApiClientError, File>({
    mutationFn: (file) => organizationsApi.submitVerification(id, file),
    onSuccess: () => client.invalidateQueries({ queryKey: dashboardKeys.all }),
  });
}

/** A Manager decides on the business license. */
export function useReviewVerification(id: string) {
  const client = useQueryClient();
  return useMutation<Organization, ApiClientError, ReviewVerificationInput>({
    mutationFn: (input) => organizationsApi.reviewVerification(id, input),
    onSuccess: () => client.invalidateQueries({ queryKey: organizationKeys.lists }),
  });
}

/** A Manager frees a tax code registered by someone who does not own the company. */
export function useReleaseTaxCode(id: string) {
  const client = useQueryClient();
  return useMutation<Organization, ApiClientError, { taxCode: string; reason: string }>({
    mutationFn: (input) => organizationsApi.releaseTaxCode(id, input),
    onSuccess: () => client.invalidateQueries({ queryKey: organizationKeys.lists }),
  });
}

export function useDeleteOrganization(id: string) {
  return useMutation({ mutationFn: () => organizationsApi.remove(id) });
}


export function useCreateOrganizationMutation() {
  return useMutation<Organization, ApiClientError, CreateOrganizationInput>({
    mutationKey: organizationMutationKeys.create,
    mutationFn: (input) => organizationsApi.create(input),
  });
}
