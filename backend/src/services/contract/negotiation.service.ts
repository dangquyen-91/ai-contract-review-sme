import { Types } from 'mongoose';
import { AppError } from '../../errors/AppError';
import { ClauseModel } from '../../models/clause.model';
import { ContractModel } from '../../models/contract.model';
import { OrganizationModel } from '../../models/organization.model';
import { RiskFindingModel } from '../../models/riskFinding.model';
import { UserModel } from '../../models/user.model';
import { decryptField } from '../../utils/fieldEncryption';
import { packageDocx, xml } from '../drafting/docx.service';
import type { CriterionResult } from '../playbook/reviewCriteria';
import {
  decisionOf,
  IssueActor,
  loadState,
  needsReview,
  requireReview,
  State,
} from './issueDecision.service';

const NEEDS_CONTENT_LABEL = 'Cần soạn nội dung đề xuất';

type FindingLean = {
  checkCode?: string | null;
  detectedBy: string;
  title: string;
  consequences?: string[];
  reason?: string | null;
  proposedRevision?: {
    originalText?: string | null;
    revisedText?: string | null;
    reason?: string | null;
  } | null;
  legalBasis?: { verification?: string | null }[];
  citations?: {
    citationLabel?: string | null;
    articleRef?: string | null;
    sourceTitle?: string | null;
    documentNumber?: string | null;
  }[];
};

const text = (value: unknown) => {
  if (value == null) return null;
  const plain = String(decryptField(value)).trim();
  return plain || null;
};

function citationLabels(finding: FindingLean | undefined) {
  if (!finding?.legalBasis?.some((entry) => entry.verification === 'verified')) return [];
  const labels = (finding.citations ?? []).map(
    (citation) =>
      citation.citationLabel?.trim() ||
      [
        citation.articleRef,
        citation.sourceTitle,
        citation.documentNumber ? `(${citation.documentNumber})` : null,
      ]
        .filter(Boolean)
        .join(' ')
        .trim(),
  );
  return [...new Set(labels.filter(Boolean))];
}

async function loadNegotiation(orgId: string, contractId: string) {
  const state = await loadState(orgId, contractId);
  const review = requireReview(state);
  const requested = state.issues.flatMap((issue) => {
    const decision = decisionOf(state, issue);
    return decision?.decision === 'request_change' ? [{ issue, decision }] : [];
  });
  const [findings, clauses] = await Promise.all([
    RiskFindingModel.find({
      reviewId: review._id,
      checkCode: { $in: requested.map(({ issue }) => issue.code) },
    })
      .select(
        'checkCode detectedBy title consequences reason proposedRevision legalBasis citations',
      )
      .lean(),
    ClauseModel.find({ reviewId: review._id }).select('index title text').lean(),
  ]);
  const findingOf = (issue: CriterionResult) =>
    (findings as FindingLean[]).find(
      (finding) =>
        finding.checkCode === issue.code &&
        (issue.source === 'document'
          ? finding.detectedBy === 'document_check'
          : finding.detectedBy === 'playbook'),
    );
  const clauseOf = (index: number | undefined) =>
    index == null ? undefined : clauses.find((clause) => clause.index === index);
  const items = requested.map(({ issue, decision }, position) => {
    const finding = findingOf(issue);
    const clause = clauseOf(issue.clauseIndex);
    const suggestedText = text(finding?.proposedRevision?.revisedText);
    const suggestedReason =
      text(finding?.proposedRevision?.reason) ??
      text(finding?.consequences?.[0]) ??
      text(issue.reason);
    const revisedText = text(decision.proposal?.revisedText) ?? suggestedText;
    const reason = text(decision.proposal?.reason) ?? suggestedReason;
    const currentText = clause ? text(finding?.proposedRevision?.originalText) : null;
    return {
      number: position + 1,
      code: issue.code,
      source: issue.source,
      title: issue.title,
      clause: clause ? { index: clause.index, title: clause.title ?? null } : null,
      kind: currentText ? 'amend' : 'add',
      currentText,
      revisedText,
      reason,
      references: citationLabels(finding),
      edited: {
        revisedText: Boolean(text(decision.proposal?.revisedText)),
        reason: Boolean(text(decision.proposal?.reason)),
      },
      suggested: { revisedText: suggestedText, reason: suggestedReason },
      needsContent: !revisedText || !reason,
      needsContentLabel: !revisedText || !reason ? NEEDS_CONTENT_LABEL : null,
      needsReview: needsReview(state, issue, decision),
      alsoFailed: (issue.absorbed ?? []).map((item) => ({
        code: item.code,
        title: item.title,
        limit: item.limit ?? null,
        limitKind: item.limitKind ?? null,
        unit: item.unit ?? null,
      })),
    };
  });
  return { state, review, items };
}

export async function getNegotiation(orgId: string, contractId: string) {
  const { state, items } = await loadNegotiation(orgId, contractId);
  return {
    contractId: String(state.contract._id),
    title: state.contract.title,
    versionNumber: state.version.versionNumber,
    reviewId: state.review ? String(state.review._id) : null,
    items,
    summary: {
      total: items.length,
      needsContent: items.filter((item) => item.needsContent).length,
      needsReview: items.filter((item) => item.needsReview).length,
      exportable: items.length > 0 && items.every((item) => !item.needsContent),
    },
  };
}

function openRequest(state: State, code: string, source: CriterionResult['source']) {
  const issue = state.issues.find((item) => item.code === code && item.source === source);
  const decision = issue && decisionOf(state, issue);
  if (!issue || decision?.decision !== 'request_change') {
    throw AppError.conflict(
      'Chỉ sửa được đề xuất của vấn đề đang chọn "Đề nghị sửa đổi".',
      'NOT_A_CHANGE_REQUEST',
    );
  }
  return issue;
}

export async function updateProposal(
  actor: IssueActor,
  contractId: string,
  code: string,
  input: { source: CriterionResult['source']; revisedText?: string | null; reason?: string | null },
) {
  const state = await loadState(actor.orgId, contractId);
  requireReview(state);
  const issue = openRequest(state, code, input.source);
  const target = decisionOf(state, issue);
  const decisions = state.decisions.map((entry) => {
    if (entry !== target) return entry;
    const current = entry.proposal ?? null;
    const pick = (value: string | null | undefined, previous: string | null | undefined) =>
      value === undefined ? (previous ?? undefined) : value?.trim() || undefined;
    const revisedText = pick(input.revisedText, current?.revisedText);
    const reason = pick(input.reason, current?.reason);
    return {
      ...entry,
      proposal:
        revisedText || reason
          ? {
              revisedText,
              reason,
              editedBy: new Types.ObjectId(actor.userId),
              editedAt: new Date(),
            }
          : undefined,
    };
  });
  await ContractModel.updateOne(
    { _id: state.contract._id },
    { $set: { issueDecisions: decisions } },
  );
  return {
    result: await getNegotiation(actor.orgId, contractId),
    title: state.contract.title,
    issue,
  };
}

function paragraph(
  value: string,
  options: {
    bold?: boolean;
    italic?: boolean;
    center?: boolean;
    size?: number;
    indent?: boolean;
  } = {},
) {
  const runs = value
    .split('\n')
    .map((line, index) => `${index ? '<w:br/>' : ''}<w:t xml:space="preserve">${xml(line)}</w:t>`);
  return `<w:p><w:pPr>${options.center ? '<w:jc w:val="center"/>' : '<w:jc w:val="both"/>'}${options.indent ? '<w:ind w:left="567"/>' : ''}<w:spacing w:after="120" w:line="320" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="${options.size ?? 26}"/><w:lang w:val="vi-VN"/>${options.bold ? '<w:b/>' : ''}${options.italic ? '<w:i/>' : ''}</w:rPr>${runs.join('')}</w:r></w:p>`;
}

async function senderName(state: State) {
  if (state.contract.ownerType === 'organization') {
    const organization = await OrganizationModel.findById(state.contract.orgId)
      .select('name')
      .lean();
    return organization?.name ?? null;
  }
  const user = await UserModel.findById(state.contract.orgId).select('name').lean();
  return user?.name ?? null;
}

export async function exportNegotiationDocx(orgId: string, contractId: string) {
  const { state, items } = await loadNegotiation(orgId, contractId);
  if (!items.length) {
    throw AppError.conflict(
      'Chưa có vấn đề nào được chọn "Đề nghị sửa đổi".',
      'NO_CHANGE_REQUESTS',
    );
  }
  const incomplete = items.filter((item) => item.needsContent);
  if (incomplete.length) {
    throw AppError.conflict('Còn mục chưa có nội dung đề xuất hoặc lý do.', 'PROPOSAL_INCOMPLETE', {
      codes: incomplete.map((item) => item.code),
    });
  }
  const sender = await senderName(state);
  const today = new Date().toLocaleDateString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const blocks = [
    paragraph('ĐỀ NGHỊ SỬA ĐỔI HỢP ĐỒNG', { bold: true, center: true, size: 30 }),
    paragraph(`Hợp đồng: ${state.contract.title} (bản dự thảo số ${state.version.versionNumber})`, {
      center: true,
      italic: true,
    }),
    paragraph(`Ngày ${today}`, { center: true, italic: true }),
    paragraph(
      `Sau khi rà soát bản dự thảo nêu trên, ${sender ?? 'chúng tôi'} đề nghị Quý đối tác xem xét các nội dung sửa đổi, bổ sung dưới đây.`,
    ),
  ];
  for (const item of items) {
    const where = item.clause?.title ? ` – ${item.clause.title}` : '';
    blocks.push(paragraph(`${item.number}. ${item.title}${where}`, { bold: true }));
    if (item.kind === 'amend') {
      blocks.push(
        paragraph('Nội dung hiện tại:', { italic: true }),
        paragraph(item.currentText!, { indent: true }),
      );
      blocks.push(
        paragraph('Đề xuất sửa thành:', { italic: true }),
        paragraph(item.revisedText!, { indent: true }),
      );
    } else {
      blocks.push(
        paragraph(
          item.clause?.title ? `Đề xuất bổ sung vào ${item.clause.title}:` : 'Đề xuất bổ sung:',
          { italic: true },
        ),
        paragraph(item.revisedText!, { indent: true }),
      );
    }
    blocks.push(paragraph(`Lý do: ${item.reason}`));
    if (item.references.length)
      blocks.push(paragraph(`Căn cứ tham chiếu: ${item.references.join('; ')}.`));
  }
  blocks.push(paragraph('Rất mong nhận được ý kiến phản hồi của Quý đối tác.'));
  if (sender) blocks.push(paragraph(sender, { bold: true }));
  return {
    buffer: await packageDocx(blocks.join('')),
    title: state.contract.title,
    versionNumber: state.version.versionNumber,
    count: items.length,
  };
}
