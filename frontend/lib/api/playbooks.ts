import { apiRequest } from "./client";
import type {
  PlaybookCandidate,
  PlaybookDefinition,
  PlaybookLegalCheck,
  PlaybookMeta,
  PlaybookReleaseDetail,
  PlaybookReleaseSummary,
  PlaybookTestRun,
  PlaybookTestRunSummary,
  PlaybookUnit,
  PlaybookUnitKind,
  PlaybookUnitSummary,
  UnitRevision,
} from "@/types/playbooks";

const base = "/manager/playbooks";
const SLOW = 60_000;

export const playbookCatalogUrl = (releaseId: string) => `/api${base}/releases/${releaseId}/catalog`;

export const playbooksApi = {
  meta: () => apiRequest<PlaybookMeta>({ url: `${base}/meta` }),
  units: (kind?: PlaybookUnitKind) =>
    apiRequest<PlaybookUnitSummary[]>({ url: `${base}/units`, params: kind ? { kind } : undefined }),
  unit: (id: string) => apiRequest<PlaybookUnit>({ url: `${base}/units/${id}` }),
  createUnit: (kind: "clause" | "contract", definition: PlaybookDefinition) =>
    apiRequest<PlaybookUnit>({ url: `${base}/units`, method: "POST", data: { kind, definition } }),
  saveUnit: (id: string, revision: number, definition: PlaybookDefinition) =>
    apiRequest<PlaybookUnit>({ url: `${base}/units/${id}`, method: "PATCH", data: { revision, definition } }),
  deleteUnit: (id: string, revision: number) =>
    apiRequest<{ id: string }>({ url: `${base}/units/${id}`, method: "DELETE", data: { revision } }),
  setUnitStatus: (id: string, revision: number, action: "retire" | "restore") =>
    apiRequest<PlaybookUnit>({ url: `${base}/units/${id}/${action}`, method: "POST", data: { revision } }),
  candidate: () => apiRequest<PlaybookCandidate>({ url: `${base}/candidate`, timeout: SLOW }),
  publish: (baseReleaseId: string, unitRevisions: UnitRevision[], notes?: string) =>
    apiRequest<{ release: PlaybookReleaseSummary }>({
      url: `${base}/publish`,
      method: "POST",
      data: { baseReleaseId, unitRevisions, ...(notes ? { notes } : {}) },
      timeout: SLOW,
    }),
  releases: () => apiRequest<PlaybookReleaseSummary[]>({ url: `${base}/releases` }),
  release: (id: string) => apiRequest<PlaybookReleaseDetail>({ url: `${base}/releases/${id}` }),
  activate: (id: string) =>
    apiRequest<{ release: PlaybookReleaseSummary; previousRelease: { id: string; version: string } | null }>({
      url: `${base}/releases/${id}/activate`,
      method: "POST",
      timeout: SLOW,
    }),
  legalCheck: () => apiRequest<PlaybookLegalCheck>({ url: `${base}/legal-check` }),
  refreshLegalCheck: () => apiRequest<PlaybookLegalCheck>({ url: `${base}/legal-check`, method: "POST", timeout: SLOW }),
  testRuns: () => apiRequest<PlaybookTestRunSummary[]>({ url: `${base}/test-runs` }),
  testRun: (id: string) => apiRequest<PlaybookTestRun>({ url: `${base}/test-runs/${id}` }),
  startTestRun: (input: { contractType: string; ourParty?: string; industry?: string; file?: File; sourceRunId?: string }) => {
    const form = new FormData();
    form.append("contractType", input.contractType);
    if (input.ourParty) form.append("ourParty", input.ourParty);
    if (input.industry) form.append("industry", input.industry);
    if (input.sourceRunId) form.append("sourceRunId", input.sourceRunId);
    if (input.file) form.append("file", input.file);
    return apiRequest<PlaybookTestRunSummary>({ url: `${base}/test-runs`, method: "POST", data: form, timeout: 120_000 });
  },
};
