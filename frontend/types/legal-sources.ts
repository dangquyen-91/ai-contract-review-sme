export type LegalSource = {
  _id: string;
  title: string;
  citationLabel: string;
  sourceType: "law" | "decree" | "circular" | "resolution" | "standard_template";
  issuingBody?: string;
  effectiveDate?: string;
  chunkCount: number;
  code?: string;
  inCatalog?: boolean;
  contractTypes?: string[];
  documentNumber?: string;
  status?: "in_force" | "amended" | "repealed" | "not_yet_effective";
  issuedDate?: string;
  expiryDate?: string;
  gazette?: string;
  origin?: LegalSourceOrigin;
  coverage?: LegalCoverage;
  ingestion?: { status: "queued" | "running" | "paused" | "completed" | "failed"; totalChunks: number; embeddedChunks: number; error?: string; resumeAt?: string };
  parts?: LegalSourcePartDetail[];
  previousParts?: LegalSourcePartDetail[];
  textKind?: LegalTextKind;
  consolidatedThrough?: string[];
};

export type LegalSourcePublisher = "official_gazette" | "national_database" | "issuing_authority" | "other";
export type LegalSourceOrigin = { publisher: LegalSourcePublisher; url?: string; retrievedAt?: string };

export type LegalCoverage = { structured: boolean; articleCount: number; lastArticle?: number; expectedArticleCount?: number; missingArticleCount: number; missingRanges: string[]; complete: boolean; warnings: string[]; chunkCount: number };
export type LegalSourcePreview = { documentNumber?: string; coverage: LegalCoverage; cleanup?: LegalTextCleanup; extraction?: LegalExtraction; checks?: LegalContentChecks; chunks: { order: number; articleRef?: string; articleTitle?: string; characters: number; preview: string }[] };

export type LegalSourceUpdate = Partial<{
  title: string;
  citationLabel: string;
  sourceType: LegalSource["sourceType"];
  status: NonNullable<LegalSource["status"]>;
  documentNumber: string | null;
  issuingBody: string | null;
  issuedDate: string | null;
  effectiveDate: string | null;
  expiryDate: string | null;
  gazette: string | null;
  origin: LegalSourceOrigin | null;
  contractTypes: string[] | null;
  expectedArticleCount: number | null;
}>;

export type LegalSourceCatalogEntry = {
  code: string;
  label: string;
  usedByProfiles: { code: string; name: string }[];
  checkCodes: string[];
  legalSource: { _id: string; title: string; status?: LegalSource["status"]; ingestionStatus: NonNullable<LegalSource["ingestion"]>["status"] | null } | null;
};

export type AdminHealth = { status: "ok" };

export type LegalTextKind = "original" | "consolidated";

export type LegalTextCleanup = { pageFurnitureLines: number; footnoteLines: number; droppedTailLines: number; stoppedAt?: string; stoppedAtKind?: "signature" | "consolidation" | "appendix" };
export type LegalExtraction = { method: "text_layer" | "ocr" | "mixed" | "docx" | "doc" | "txt"; pageCount?: number; ocrPageCount: number; ocrConfidence?: number; lowConfidence: boolean };
export type LegalArticleDifference = { article: string; kind: "different" | "missing_in_reference"; similarity?: number; main?: string; reference?: string };

export type LegalSourcePartDetail = {
  fileName?: string;
  articleFrom?: number;
  articleTo?: number;
  chunkCount: number;
  skippedArticles: string[];
  uploadedAt: string;
  replacedAt?: string;
  cleanup?: LegalTextCleanup;
  extraction?: LegalExtraction;
  notes?: string[];
  hasFile?: boolean;
  fileSize?: number;
  crossCheck?: {
    result: "same" | "different";
    referenceFileName?: string;
    hasReferenceFile: boolean;
    compared: number;
    differing: number;
    onlyInReference: number;
    differences: string[];
    acknowledged: boolean;
    checkedAt: string;
  };
};


export type LegalContentChecks = {
  origin?: { ok: boolean; message?: string };
  documentNumber?: { result: "match" | "mismatch" | "consolidated_number" | "not_checked"; entered?: string; detected?: string };
  anchors?: { result: "ok" | "failed" | "not_applicable"; checked: number; failures: { reason?: "missing_article" | "missing_text"; article: number; clause?: number; verifyText: string; checks: string[]; message: string }[] };
  crossCheck?: { result: "same" | "different" | "not_required" | "missing_reference"; required: boolean; compared: number; differing: number; differences: LegalArticleDifference[]; onlyInReference: number; sameFile?: boolean };
};

export type LegalContentChanges = {
  unchanged: number;
  changed: number;
  added: number;
  removed: number;
  changedRefs: string[];
  addedRefs: string[];
  removedRefs: string[];
  removedCitations: number;
};

export type LegalContentPreview = {
  documentNumber?: string;
  coverage: LegalCoverage;
  parts: { fileName?: string; chunkCount: number; skippedArticles: string[]; cleanup?: LegalTextCleanup; extraction?: LegalExtraction; notes: string[] }[];
  checks: LegalContentChecks;
  changes: LegalContentChanges;
};

export type LegalFileLink = { url: string; expiresAt: string; fileName?: string };

export type LegalSourceHistoryAction = "created" | "part_appended" | "updated" | "status_changed" | "ingestion_resumed" | "reparsed" | "content_replaced" | "deleted";

export type LegalSourceHistoryEvent = {
  _id: string;
  action: LegalSourceHistoryAction;
  actor: { id: string; name: string | null; email: string | null };
  actorRole?: string;
  details: Record<string, unknown>;
  createdAt: string;
};

export type LegalSourceHistory = { items: LegalSourceHistoryEvent[]; page: number; limit: number; total: number; totalPages: number };

export type LegalHierarchyLevel = "part" | "chapter" | "section" | "subsection";

export type LegalStoredChunk = {
  order: number;
  text: string;
  articleRef: string | null;
  articleNumber: number | null;
  articleKey: string | null;
  articleTitle: string | null;
  clauseFrom: number | null;
  clauseTo: number | null;
  hierarchy: { level: LegalHierarchyLevel; number: string; title: string | null }[];
  embedded: boolean;
  embeddingModel: string | null;
};

export type LegalUsageRefStatus = "verified" | "source_unavailable" | "article_not_found" | "anchor_not_found";

export type LegalSourceUsage = {
  criteriaSet: {
    version: string;
    checkCount: number;
    articleCount: number;
    problemCount: number;
    refs: {
      article: number;
      clause: number | null;
      verifyText: string;
      status: LegalUsageRefStatus;
      checks: { code: string | null; title: string; kind: "check" | "required_content"; unit: { id: string; title: string } | null }[];
    }[];
  };
  reviews: { findings: number; reviews: number; accounts: number; lastAt: string | null };
  chats: { answers: number; versions: number; accounts: number; lastAt: string | null };
  drafts: number;
};

export type LegalSourceText = {
  source: Pick<LegalSource, "_id" | "title" | "citationLabel" | "code" | "documentNumber" | "status" | "textKind" | "coverage" | "ingestion">;
  chunks: LegalStoredChunk[];
};
