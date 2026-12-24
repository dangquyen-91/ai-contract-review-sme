import { apiClient, apiRequest } from "@/lib/api/client";
import type { AdminHealth, LegalContentChanges, LegalContentPreview, LegalFileLink, LegalSource, LegalSourceCatalogEntry, LegalSourceHistory, LegalSourceHistoryEvent, LegalSourcePreview, LegalSourceText, LegalSourceUpdate, LegalSourceUsage } from "@/types/legal-sources";

export type LegalFileKind = "part" | "part-reference" | "previous" | "previous-reference";
export type LegalContentResult = LegalSource & { changes: LegalContentChanges };

export const legalSourcesApi = {
  catalog(signal?: AbortSignal) {
    return apiRequest<LegalSourceCatalogEntry[]>({ url: "/manager/legal-sources/catalog", signal });
  },
  detail(id: string, signal?: AbortSignal) {
    return apiRequest<LegalSource>({ url: `/manager/legal-sources/${encodeURIComponent(id)}`, signal });
  },
  async history(id: string, page: number, limit: number, action: string, signal?: AbortSignal): Promise<LegalSourceHistory> {
    const response = await apiClient.get<{ data: LegalSourceHistoryEvent[]; meta: Omit<LegalSourceHistory, "items"> }>(`/manager/legal-sources/${encodeURIComponent(id)}/history`, { params: { page, limit, ...(action ? { action } : {}) }, signal });
    return { items: response.data.data, ...response.data.meta };
  },
  articles(id: string, signal?: AbortSignal) {
    return apiRequest<LegalSourceText>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/articles`, signal, timeout: 60_000 });
  },
  usage(id: string, signal?: AbortSignal) {
    return apiRequest<LegalSourceUsage>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/usage`, signal, timeout: 60_000 });
  },
  update(id: string, data: LegalSourceUpdate) {
    return apiRequest<LegalSource>({ url: `/manager/legal-sources/${encodeURIComponent(id)}`, method: "PATCH", data });
  },
  preview(data: FormData) {
    return apiRequest<LegalSourcePreview>({ url: "/manager/legal-sources/preview", method: "POST", data, timeout: 190_000 });
  },
  appendPart(id: string, data: FormData) {
    return apiRequest<LegalSource>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/parts`, method: "POST", data, timeout: 190_000 });
  },
  previewContent(id: string, data: FormData) {
    return apiRequest<LegalContentPreview>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/content/preview`, method: "POST", data, timeout: 190_000 });
  },
  replaceContent(id: string, data: FormData) {
    return apiRequest<LegalContentResult>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/content`, method: "PUT", data, timeout: 190_000 });
  },
  previewReparse(id: string, expectedArticleCount?: number) {
    return apiRequest<LegalContentPreview>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/reparse/preview`, method: "POST", data: expectedArticleCount ? { expectedArticleCount } : {}, timeout: 190_000 });
  },
  reparse(id: string, expectedArticleCount?: number) {
    return apiRequest<LegalContentResult>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/reparse`, method: "POST", data: expectedArticleCount ? { expectedArticleCount } : {}, timeout: 190_000 });
  },
  fileLink(id: string, kind: LegalFileKind, partIndex: number) {
    return apiRequest<LegalFileLink>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/files/${kind}/${partIndex}` });
  },
  resume(id: string) {
    return apiRequest<LegalSource>({ url: `/manager/legal-sources/${encodeURIComponent(id)}/resume`, method: "POST", timeout: 190_000 });
  },
  list() {
    return apiRequest<LegalSource[]>({ url: "/manager/legal-sources" });
  },
  health() {
    return apiRequest<AdminHealth>({ url: "/admin/health" });
  },
  async create(body: FormData) {
    const response = await apiClient.post<{ success: true; data: LegalSource }>("/manager/legal-sources", body, { timeout: 190_000 });
    return response.data.data;
  },
  async remove(id: string) {
    await apiClient.delete(`/manager/legal-sources/${encodeURIComponent(id)}`, { timeout: 190_000 });
  },
};
