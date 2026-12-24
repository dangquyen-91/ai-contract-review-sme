export const organizationKeys = {
  addressOptions: ["organization-address-options"] as const,
  all: ["organizations"] as const,
  lists: ["organizations", "list"] as const,
  list: (page: number, limit: number, filters: { search?: string; industry?: string; verification?: string } = {}) => ["organizations", "list", { page, limit, search: filters.search ?? "", industry: filters.industry ?? "", verification: filters.verification ?? "" }] as const,
};

export const reviewPolicyKeys = {
  policy: (orgId: string) => ["review-policy", orgId] as const,
  options: (orgId: string) => ["review-policy", orgId, "options"] as const,
  histories: (orgId: string) => ["review-policy", orgId, "history"] as const,
  history: (orgId: string, page: number) => ["review-policy", orgId, "history", page] as const,
};

export const organizationMutationKeys = {
  all: ["organizations"] as const,
  create: ["organizations", "create"] as const,
};
