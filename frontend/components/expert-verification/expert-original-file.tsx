"use client";

import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ContractFilePreview } from "@/components/review/document/original-contract-preview";
import { useExpertFullText, useExpertOriginalFile } from "@/hooks/expert-verification/use-expert-original-file";
import { clauseRangeInText } from "@/lib/review/verification-display";
import type { ExpertWorkspace } from "@/types/verification-workspace";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const previewTypes = new Set(["application/pdf", "image/jpeg", "image/png", DOCX_MIME]);

type Clause = ExpertWorkspace["clauses"][number];

export function ExpertOriginalFile({ reviewId, attempt, mimeType, clause, request, onBack }: {
  reviewId: string;
  attempt: number;
  mimeType?: string;
  clause?: Clause;
  request?: number;
  onBack: () => void;
}) {
  if (mimeType && previewTypes.has(mimeType)) {
    return (
      <ExpertOriginalFilePreview
        reviewId={reviewId}
        attempt={attempt}
        mimeType={mimeType}
        clause={clause}
        request={request}
        onBack={onBack}
      />
    );
  }

  return (
    <div className="p-5 text-ui">
      <p>Định dạng này cần mở bằng ứng dụng trên thiết bị.</p>
      <Button asChild variant="outline" size="sm">
        <a href={`/api/reviews/${reviewId}/verification/original-file?attempt=${attempt}`}>Tải file gốc</a>
      </Button>
    </div>
  );
}

function ExpertOriginalFilePreview({ reviewId, attempt, mimeType, clause, request, onBack }: {
  reviewId: string;
  attempt: number;
  mimeType: string;
  clause?: Clause;
  request?: number;
  onBack: () => void;
}) {
  const fileQuery = useExpertOriginalFile(reviewId, attempt);
  const trustedMime = fileQuery.data?.type;
  const shownMime = trustedMime && previewTypes.has(trustedMime) ? trustedMime : mimeType;
  // DOCX and PDF can highlight the clause; it is found by its unmasked wording from the full text.
  const canHighlight = shownMime === DOCX_MIME || shownMime === "application/pdf";
  const fullText = useExpertFullText(reviewId, attempt, canHighlight && Boolean(clause));
  const text = fullText.data?.text ?? "";
  const range = clause && text ? clauseRangeInText(text, clause) : null;
  const quote = range ? text.slice(range.start, range.end) : clause?.text?.trim();
  const waitingForText = fullText.isFetching && !fullText.data;
  const target = useMemo(
    () => (canHighlight && quote && request !== undefined && !waitingForText ? { text: quote, requestId: request } : null),
    [canHighlight, quote, request, waitingForText],
  );

  return (
    <div className="min-h-0 flex-1 overflow-hidden">
      <ContractFilePreview fileQuery={fileQuery} mimeType={shownMime} target={target} highlightPdf onTextFallback={onBack} />
    </div>
  );
}
