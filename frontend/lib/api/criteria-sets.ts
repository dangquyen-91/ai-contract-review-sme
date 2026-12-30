import { apiRequest } from "./client";
import type {
  CriteriaSetCandidate,
  CriteriaSetDefinition,
  CriteriaSetLegalCheck,
  CriteriaSetMeta,
  CriteriaSetReleaseDetail,
  CriteriaSetReleaseSummary,
  CriteriaSetTestRun,
  CriteriaSetTestRunSummary,
  CriteriaSetUnit,
  CriteriaSetUnitKind,
  CriteriaSetUnitSummary,
  UnitRevision,
} from "@/types/criteria-sets";

const base = "/manager/criteria-sets";
const SLOW = 60_000;

export const criteriaSetCatalogUrl = (releaseId: string) => `/api${base}/releases/${releaseId}/catalog`;

export const criteriaSetsApi = {
  meta: () => apiRequest<CriteriaSetMeta>({ url: `${base}/meta` }),
  units: (kind?: CriteriaSetUnitKind) =>
    apiRequest<CriteriaSetUnitSummary[]>({ url: `${base}/units`, params: kind ? { kind } : undefined }),
  unit: (id: string) => apiRequest<CriteriaSetUnit>({ url: `${base}/units/${id}` }),
  createUnit: (kind: "clause" | "contract", definition: CriteriaSetDefinition) =>
    apiRequest<CriteriaSetUnit>({ url: `${base}/units`, method: "POST", data: { kind, definition } }),
  saveUnit: (id: string, revision: number, definition: CriteriaSetDefinition) =>
    apiRequest<CriteriaSetUnit>({ url: `${base}/units/${id}`, method: "PATCH", data: { revision, definition } }),
  deleteUnit: (id: string, revision: number) =>
    apiRequest<{ id: string }>({ url: `${base}/units/${id}`, method: "DELETE", data: { revision } }),
  setUnitStatus: (id: string, revision: number, action: "retire" | "restore") =>
    apiRequest<CriteriaSetUnit>({ url: `${base}/units/${id}/${action}`, method: "POST", data: { revision } }),
  candidate: () => apiRequest<CriteriaSetCandidate>({ url: `${base}/candidate`, timeout: SLOW }),
  publish: (baseReleaseId: string, unitRevisions: UnitRevision[], notes?: string) =>
    apiRequest<{ release: CriteriaSetReleaseSummary }>({
      url: `${base}/publish`,
      method: "POST",
      data: { baseReleaseId, unitRevisions, ...(notes ? { notes } : {}) },
      timeout: SLOW,
    }),
  releases: () => apiRequest<CriteriaSetReleaseSummary[]>({ url: `${base}/releases` }),
  release: (id: string) => apiRequest<CriteriaSetReleaseDetail>({ url: `${base}/releases/${id}` }),
  activate: (id: string) =>
    apiRequest<{ release: CriteriaSetReleaseSummary; previousRelease: { id: string; version: string } | null }>({
      url: `${base}/releases/${id}/activate`,
      method: "POST",
      timeout: SLOW,
    }),
  legalCheck: () => apiRequest<CriteriaSetLegalCheck>({ url: `${base}/legal-check` }),
  refreshLegalCheck: () => apiRequest<CriteriaSetLegalCheck>({ url: `${base}/legal-check`, method: "POST", timeout: SLOW }),
  testRuns: () => apiRequest<CriteriaSetTestRunSummary[]>({ url: `${base}/test-runs` }),
  testRun: (id: string) => apiRequest<CriteriaSetTestRun>({ url: `${base}/test-runs/${id}` }),
  startTestRun: (input: { contractType: string; ourParty?: string; industry?: string; file?: File; sourceRunId?: string }) => {
    const form = new FormData();
    form.append("contractType", input.contractType);
    if (input.ourParty) form.append("ourParty", input.ourParty);
    if (input.industry) form.append("industry", input.industry);
    if (input.sourceRunId) form.append("sourceRunId", input.sourceRunId);
    if (input.file) form.append("file", input.file);
    return apiRequest<CriteriaSetTestRunSummary>({ url: `${base}/test-runs`, method: "POST", data: form, timeout: 120_000 });
  },
};
