import type { DashboardContractFilter } from "@/types/dashboard";

export const contractKeys = {
  all: ["contracts"] as const,
  profiles: ["contract-profiles"] as const,
  lists: ["contracts", "list"] as const,
  list: (filter: DashboardContractFilter & { page?: number; search?: string }, scope = "session") => ["contracts", "list", scope, { ...filter, page: filter.page ?? 1, search: filter.search || undefined }] as const,
  detail: (id: string) => ["contracts", id, "detail"] as const,
  text: (id: string) => ["contracts", id, "text"] as const,
  textView: (id: string, redacted: boolean, mode: "token" | "partial", version?: string) => ["contracts", id, "text", redacted ? "redacted" : "full", ...(redacted ? [mode] : []), version] as const,
  file: (id: string, version?: string) => ["contracts", id, "file", version] as const,
  redactedFile: (id: string, version?: string) => ["contracts", id, "file", "redacted", version] as const,
  fileBase: (id: string) => ["contracts", id, "file"] as const,
  result: (id: string) => ["contracts", id, "review-result"] as const,
  shareSummary: (id: string, version?: string) => ["contracts", id, "share-summary", version] as const,
  clauses: (id: string) => ["contracts", id, "clauses"] as const,
  keyTerms: (id: string) => ["contracts", id, "key-terms"] as const,
  findings: (id: string) => ["contracts", id, "findings"] as const,
  chat: (id: string) => ["contracts", id, "chat"] as const,
  versions: (id: string) => ["contracts", id, "versions"] as const,
  versionMatch: (id: string) => ["contracts", id, "version-match"] as const,
};

export const contractMutationKeys = {
  upload: ["contracts", "upload"] as const,
  uploadVersion: ["contracts", "upload-version"] as const,
  review: ["contracts", "review"] as const,
};

export const issueKeys = {
  list: (contractId: string) => ["contracts", contractId, "issues"] as const,
  negotiation: (contractId: string) => ["contracts", contractId, "negotiation"] as const,
};

export const criteriaKeys = {
  review: (reviewId: string) => ["criteria", "review", reviewId] as const,
  scope: (contractId: string) => ["criteria", "scope", contractId] as const,
  compare: (contractId: string, from: string, to: string) => ["criteria", "compare", contractId, from, to] as const,
  contractType: (code: string, party?: string, industry?: string) => ["criteria", "type", code, party ?? "", industry ?? ""] as const,
};
