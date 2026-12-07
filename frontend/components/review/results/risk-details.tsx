"use client";

import type { ContractQuote, ContractReviewResult, RiskFinding } from "@/types/contracts";
import { clauseLabel } from "@/lib/review/clause-label";
import { legalBasisLinks, legalSourceLink } from "@/lib/review/legal-source-links";
import { LegalSourceLink } from "./legal-source-link";
import styles from "@/styles/review/review-design.module.css";

function DetailList({ title, points, recommendation = false }: { title: string; points?: string[]; recommendation?: boolean }) {
  if (!points?.length) return null;
  return (
    <section className={recommendation ? styles.recommendation : undefined}>
      <h4>{title}</h4>
      <ul>{points.map((point, index) => <li key={index} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{point}</li>)}</ul>
    </section>
  );
}

function LegalBasisLinks({ chunkIds, citations }: { chunkIds?: string[]; citations?: RiskFinding["citations"] }) {
  const links = legalBasisLinks(chunkIds, citations);
  if (!links.length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {links.map((link) => <LegalSourceLink key={link.url} link={link} showLabel={links.length > 1} />)}
    </span>
  );
}

function CitationLink({ citation }: { citation: RiskFinding["citations"][number] }) {
  const link = legalSourceLink(citation);
  if (!link) return null;
  return <> · <LegalSourceLink link={link} className="text-xs" /></>;
}

export function RiskDetails({ finding, clauses, onSource }: {
  finding: RiskFinding;
  clauses?: ContractReviewResult["clauses"];
  onSource?: (source: ContractQuote) => void;
}) {
  return (
    <div className={styles.details}>
      {!!finding.evidence?.length && (
        <section>
          <h4>Bằng chứng trong hợp đồng</h4>
          {finding.evidence.map((item, index) => (
            <div key={index} className={styles.detailQuote}>
              {item.label && <p className="m-0 text-[11px] font-medium text-[#73766f]">{item.label}</p>}
              {item.quote && <blockquote className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">“{item.quote}”</blockquote>}
              {item.value != null && <p className="mb-0 mt-1 text-xs text-[#73766f]">Giá trị ghi nhận: {typeof item.value === "boolean" ? item.value ? "Có" : "Không" : String(item.value)}</p>}
              {item.quote && item.clauseIndex != null && onSource && (
                <button type="button" className={`${styles.textAction} mt-1`} onClick={() => onSource({ quote: item.quote!, clauseIndex: item.clauseIndex!, startOffset: item.startOffset, endOffset: item.endOffset })}>
                  Xem vị trí · {clauseLabel(clauses?.find((clause) => clause.index === item.clauseIndex)
                    ?? (finding.clause?.index === item.clauseIndex ? finding.clause : { index: item.clauseIndex }))} <span aria-hidden="true">↗</span>
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      {finding.basis && (
        <section>
          <h4>{finding.basis.kind === "law" ? "Quy định được đối chiếu" : "Tiêu chí đánh giá"}</h4>
          <p className="mb-0 mt-1">{finding.basis.statement}</p>
        </section>
      )}
      {finding.noVerifiedLegalBasis && <p role="note" className={`${styles.notice} m-0`}>Không có căn cứ pháp lý được xác minh cho mục này.</p>}
      {finding.question && (
        <section>
          <h4>{finding.outcome === "referral" ? "Câu hỏi cho chuyên gia" : "Nội dung cần làm rõ"}</h4>
          <p className="mb-0 mt-1 whitespace-pre-wrap">{finding.question}</p>
        </section>
      )}
      <DetailList title="Vấn đề" points={finding.problem} />
      <DetailList title="Ảnh hưởng" points={finding.consequences} />
      <DetailList title="Đề xuất xử lý" points={finding.recommendations} recommendation />
      {!!finding.legalBasis?.length && (
        <section>
          <h4>Căn cứ và tham chiếu</h4>
          <ul>
            {finding.legalBasis.map((item, index) => (
              <li key={index}>
                <span className={`block text-[11px] font-medium ${item.verification === "verified" ? "text-[#346538]" : "text-[#73766f]"}`}>
                  {item.role === "fallback" ? "Quy định khi không có thỏa thuận" : item.role === "reference" ? "Nguồn tham khảo" : "Căn cứ đối chiếu"}
                  {item.verification === "verified" ? " · Đã xác minh" : item.verification === "partially_verified" ? " · Xác minh một phần" : item.verification === "not_in_knowledge_base" ? " · Chưa xác minh trong kho pháp lý" : item.verification === "unreferenced" ? " · Chưa có nguồn đối chiếu" : ""}
                </span>
                {item.text}
                <LegalBasisLinks chunkIds={item.legalKnowledgeChunkIds} citations={finding.citations} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!!finding.citations?.length && (
        <section>
          <h4>Nguồn tham chiếu</h4>
          <ul>
            {finding.citations.map((citation, index) => (
              <li key={`${citation.legalKnowledgeChunkId}-${index}`}>
                <strong className="font-medium text-[#292c28]">{citation.citationLabel || citation.sourceTitle}</strong>
                {citation.articleRef && ` · ${citation.articleRef}`}
                {citation.inKnowledgeBase === false && <span data-citation-removed className="text-xs text-[#93988e]"> (văn bản đã gỡ khỏi kho pháp lý)</span>}
                <CitationLink citation={citation} />
                {citation.chunkText && <p className="mb-0 mt-1 whitespace-pre-wrap">{citation.chunkText}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {finding.proposedRevision?.revisedText && (
        <section className={styles.revision}>
          <h4>Đề xuất chỉnh sửa</h4>
          {finding.proposedRevision.originalText && (
            <div>
              <p className="m-0 text-[11px] font-medium text-[#73766f]">Nội dung gốc</p>
              <blockquote className={`${styles.revisionOriginal} whitespace-pre-wrap break-words [overflow-wrap:anywhere]`}>{finding.proposedRevision.originalText}</blockquote>
            </div>
          )}
          <div>
            <p className="m-0 text-[11px] font-medium text-[#346538]">Nội dung đề xuất</p>
            <p className={`${styles.revisionNew} whitespace-pre-wrap break-words [overflow-wrap:anywhere]`}>{finding.proposedRevision.revisedText}</p>
          </div>
          {finding.proposedRevision.reason && <p className="m-0 text-xs text-[#73766f]">{finding.proposedRevision.reason}</p>}
        </section>
      )}
    </div>
  );
}
