"use client";

import { ReviewAnalysisPane } from "@/components/review/results/review-analysis-pane";
import { ContractDocumentText, FullDocument, MaskedFullDocument } from "@/components/review/document/contract-document-text";
import { Button } from "@/components/ui/button";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useContractText } from "@/hooks/contracts/use-contracts";
import workspaceStyles from "@/styles/review/review-workspace.module.css";
import styles from "@/styles/review/review-design.module.css";
import { Icon } from "@/components/ui/icon";
import { OriginalContractPreview } from "@/components/review/document/original-contract-preview";
import { RedactedDocument } from "@/components/review/document/redacted-document";
import { mappableSpans, toDisplayRange } from "@/lib/review/redacted-offsets";
import type { ContractQuote, ContractReviewResult } from "@/types/contracts";

export function ReviewWorkbench({ result, showSummary = true, initialSource }: { result: ContractReviewResult; showSummary?: boolean; initialSource?: ContractQuote }) {
  const initialOriginal = Boolean(initialSource && result.contract.currentVersion?.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  const [activeClause, setActiveClause] = useState<number | null>(initialSource?.clauseIndex ?? null);
  const [activeSource, setActiveSource] = useState<ContractQuote | undefined>(initialSource);
  const [navigationRequest, setNavigationRequest] = useState(0);
  const [originalTarget, setOriginalTarget] = useState<{ index: number; requestId: number; quote?: string } | null>(initialOriginal && initialSource?.clauseIndex !== undefined ? { index: initialSource.clauseIndex, requestId: 1, quote: initialSource.quote } : null);
  const [viewMode, setViewMode] = useState<"original" | "text" | "redacted">(initialSource ? (initialOriginal ? "original" : "text") : "redacted");
  const [docxTextFallback, setDocxTextFallback] = useState(false);
  const sectionId = useId();
  const contractBodyRef = useRef<HTMLDivElement>(null);
  const savedScroll = useRef(0);
  const restoreScroll = useRef<number | null>(null);
  const clauses = useMemo(() => [...result.clauses].sort((a, b) => a.index - b.index), [result.clauses]);
  const contractId = result.contract.id ?? result.contract._id;
  const redactedQuery = useContractText(contractId ?? "", {
    redacted: true,
    redactionMode: "partial",
    // The full-text view reads the same masked text, with clause positions mapped onto it.
    enabled: viewMode === "redacted" || viewMode === "text",
    version: result.contract.updatedAt,
  });
  const fullQuery = useContractText(contractId ?? "", {
    redacted: false,
    // Unmasked text is only used to locate a clause in the original file, never shown.
    enabled: viewMode === "original" && originalTarget !== null,
    version: result.contract.updatedAt,
  });
  const text = fullQuery.isError ? "" : fullQuery.data?.text ?? "";
  const maskedData = redactedQuery.data?.redacted === true && redactedQuery.data.redactionMode === "partial" ? redactedQuery.data : undefined;
  const maskedText = maskedData?.text ?? "";
  const spans = useMemo(() => mappableSpans(maskedData?.redactionSpans), [maskedData]);
  // Without source offsets (older server) the text is shown without clause positions.
  const displayClauses = useMemo(() => spans ? clauses.map((clause) => {
    const { start, end } = toDisplayRange(clause.startOffset, clause.endOffset, spans);
    return { ...clause, startOffset: start, endOffset: end };
  }) : [], [clauses, spans]);
  const displaySource = useMemo(() => {
    if (!activeSource || !spans || activeSource.startOffset == null) return activeSource;
    const { start, end } = toDisplayRange(activeSource.startOffset, activeSource.startOffset + activeSource.quote.length, spans);
    return { ...activeSource, startOffset: start, endOffset: end, quote: maskedText.slice(start, end) };
  }, [activeSource, spans, maskedText]);
  const originalClause = originalTarget ? clauses.find((clause) => clause.index === originalTarget.index) : undefined;
  const previewTarget = originalClause && originalTarget && text ? {
    text: originalTarget.quote ?? text.slice(originalClause.startOffset, originalClause.endOffset),
    context: text.slice(originalClause.startOffset, originalClause.endOffset),
    requestId: originalTarget.requestId,
  } : null;
  const mimeType = result.contract.currentVersion?.mimeType;
  const isDocx = mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const canShowOriginal = Boolean(contractId && mimeType && [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/png",
    "image/jpeg",
  ].includes(mimeType));
  const showOriginal = canShowOriginal && viewMode === "original";

  function applyDocumentMode(mode: typeof viewMode, clauseIndex?: number, source?: ContractQuote) {
    if (mode === "redacted") setDocxTextFallback(false);
    const body = contractBodyRef.current;
    if (body) savedScroll.current = body.scrollTop / Math.max(1, body.scrollHeight - body.clientHeight);
    restoreScroll.current = savedScroll.current;
    setActiveClause(clauseIndex ?? null);
    setActiveSource(source);
    setOriginalTarget((current) => mode === "original" && clauseIndex !== undefined ? { index: clauseIndex, requestId: (current?.requestId ?? 0) + 1, quote: source?.quote } : null);
    setViewMode(mode);
    if (clauseIndex !== undefined) setNavigationRequest((current) => current + 1);
  }

  function selectDocumentMode(mode: typeof viewMode) {
    if (mode === viewMode) return;
    applyDocumentMode(mode);
  }

  useLayoutEffect(() => {
    if (showOriginal || redactedQuery.isPending) return;
    const body = contractBodyRef.current;
    if (body && restoreScroll.current !== null) {
      body.scrollTo({ top: restoreScroll.current * Math.max(0, body.scrollHeight - body.clientHeight), behavior: "instant" });
      restoreScroll.current = null;
    }
  }, [viewMode, showOriginal, redactedQuery.isPending]);

  function scrollToClause(index: number) {
    const clause = contractBodyRef.current?.querySelector<HTMLElement>(`[data-clause-index="${index}"]`);
    const target = clause?.querySelector<HTMLElement>("[data-source-quote]") ?? clause;
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    target?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (viewMode !== "text" || activeClause === null) return;
    scrollToClause(activeClause);
  }, [activeClause, displaySource, viewMode, maskedText, navigationRequest]);

  function jumpToClause(index: number) {
    applyDocumentMode(isDocx && canShowOriginal ? "original" : "text", index);
  }

  function jumpToSource(source: ContractQuote) {
    applyDocumentMode(isDocx && canShowOriginal ? "original" : "text", source.clauseIndex, source);
  }

  return (
    <>
      
      <div className={`${styles.scope} ${workspaceStyles.resultColumns} grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] items-stretch [@media_(max-width:_1080px)]:grid-cols-[1fr] ${workspaceStyles.splitPane}`}>
        <ReviewAnalysisPane result={result} sectionId={sectionId} isDocx={isDocx} showSummary={showSummary} onJumpToClause={jumpToClause} onJumpToSource={jumpToSource} />
        <section className={`${workspaceStyles.documentPane} min-w-0 min-h-0 grid grid-rows-[auto_auto_minmax(0,1fr)] [@media_(max-width:_1080px)]:block`} id={`${sectionId}-document`} aria-label="Nội dung hợp đồng">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e4e6df] bg-[#fbfcfa] px-5 py-4">
            <div className="min-w-0"><h3 className={styles.sectionHeading}>Nội dung hợp đồng</h3><p className="mb-0 mt-1 max-w-[360px] truncate text-[11px] text-[#93988e]">{result.contract.currentVersion?.fileName ?? result.contract.title}</p></div>

          </div>
          <div className="border-b border-[#e4e6df] bg-white px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex max-w-full flex-wrap gap-1" role="group" aria-label="Chế độ xem văn bản">
                {(["redacted", "text"] as const).map((mode) => <Button variant={viewMode === mode ? "default" : "outline"} size="sm" type="button" key={mode} aria-pressed={viewMode === mode} onClick={() => selectDocumentMode(mode)} >{mode === "redacted" ? (isDocx ? "Bản DOCX đã che" : "Văn bản đã che") : "Văn bản đầy đủ"}</Button>)}
              </div>
              {canShowOriginal && <Button variant={showOriginal ? "default" : "outline"} size="sm" type="button" aria-pressed={showOriginal} onClick={() => selectDocumentMode("original")} ><Icon name="document" className="h-4 w-4" />Xem file gốc</Button>}
            </div>
            <details className="mt-1.5 max-h-40 overflow-y-auto text-ui-meta leading-5 text-[#607087]"><summary className="w-fit cursor-pointer text-[#536881]">Thông tin hiển thị & bảo mật</summary>
            {viewMode === "redacted" && <p className="mb-0 mt-3 text-ui-meta leading-5 text-[#607087]">Bản đã che vẫn giữ một phần thông tin để đối chiếu.</p>}
            <p className="mb-0 mt-3 text-ui leading-6 text-[#607087]">{viewMode === "redacted" ? "Giữ 4 số cuối tài khoản và 3 số cuối điện thoại để đối chiếu. Tên dùng nhãn thay thế; email giữ ký tự đầu và tên miền; CCCD, ngày sinh, địa chỉ được che hoàn toàn khi nhận diện." : showOriginal ? "File gốc hiển thị nội dung đầy đủ để đối chiếu và không được che trong chế độ này." : "Văn bản đầy đủ được che thông tin nhạy cảm giống bản đã che, kèm vị trí điều khoản để đối chiếu."}</p>
            {viewMode !== "original" && <p role="note" className="mb-0 mt-2 border-l-2 border-[#e1b96d] pl-3 text-ui-meta leading-6 text-[#79581b]">{viewMode === "redacted" && isDocx ? "Bản DOCX đã che là bản xem riêng; file gốc được giữ nguyên. " : "Chỉ áp dụng cho khung văn bản này. "}Tóm tắt, rủi ro, chat và file gốc có thể còn thông tin đầy đủ.</p>}
            <p className="mb-0 mt-2">Việc nhận diện phụ thuộc cấu hình hợp đồng. Tên dùng nhãn Cá nhân 1 nhất quán trong bản xem. Email chỉ giữ ký tự đầu và tên miền, ví dụ m•••@gmail.com. Khi số cuối trùng nhau, nhãn Tài khoản hoặc Điện thoại giúp phân biệt các giá trị. Dấu chấm có độ dài cố định, không phản ánh số ký tự thật. Đây là bản đối chiếu nội bộ, không phải bản báo cáo chia sẻ đã che toàn bộ.</p>
            </details>
          </div>
          <div className={`${workspaceStyles.documentBody} min-h-0 overflow-hidden [@media_(max-width:_1080px)]:h-[min(58vh,650px)] [@media_(max-width:_1080px)]:min-h-[390px]`}>
            {viewMode === "redacted" && isDocx && contractId && !docxTextFallback ? <OriginalContractPreview key="redacted-docx" redacted version={result.contract.updatedAt} contractId={contractId} mimeType={mimeType} fileName={result.contract.currentVersion?.fileName} onTextFallback={() => setDocxTextFallback(true)} /> : showOriginal && contractId && mimeType ? originalTarget ? <FullDocument query={fullQuery}><OriginalContractPreview key="original-docx" version={result.contract.updatedAt} contractId={contractId} mimeType={mimeType} fileName={result.contract.currentVersion?.fileName} target={previewTarget} /></FullDocument> : <OriginalContractPreview key="original-file" version={result.contract.updatedAt} contractId={contractId} mimeType={mimeType} fileName={result.contract.currentVersion?.fileName} /> :
              <div ref={contractBodyRef} className="h-full overflow-y-auto scroll-smooth p-[26px] [@media_(max-width:_580px)]:p-[18px] motion-reduce:scroll-auto">
                {viewMode === "redacted" ? <RedactedDocument data={redactedQuery.data} isPending={redactedQuery.isPending && Boolean(contractId)} isError={redactedQuery.isError} isFetching={redactedQuery.isFetching} onRetry={() => { void redactedQuery.refetch(); }} /> : <MaskedFullDocument query={redactedQuery}><ContractDocumentText clauses={displayClauses} text={maskedText} activeClause={activeClause} activeSource={displaySource} /></MaskedFullDocument>}
              </div>}
          </div>
        </section>
      </div>
    </>
  );
}
