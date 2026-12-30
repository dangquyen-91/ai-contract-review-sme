import { AppError } from '../../errors/AppError';
import { getActiveCriteriaSet } from '../criteria/criteriaSetRelease.service';
import { normalizeLegalPhrase } from '../criteria/quoteMatching';
import { ArticleDifference, compareArticles } from './legalCrossCheck';
import type { LegalArticleText } from './legalDocumentParser.service';

export interface OriginLike {
  publisher?: string | null;
  url?: string | null;
}

export interface OriginCheck {
  ok: boolean;
  message?: string;
}

export type DocumentNumberResult = 'match' | 'mismatch' | 'consolidated_number' | 'not_checked';

export interface DocumentNumberCheck {
  result: DocumentNumberResult;
  entered?: string;
  detected?: string;
  message?: string;
}

const CONSOLIDATED_NUMBER_RE = /\/VBHN-/i;

const normalizeNumber = (value: string) => value.normalize('NFC').toUpperCase().replace(/\s+/g, '');

export function checkOrigin(origin: OriginLike | null | undefined, gazette?: string | null): OriginCheck {
  if (!origin?.publisher) {
    return { ok: false, message: 'Say where the text was taken from: origin.publisher and origin.url are required' };
  }
  if (!origin.url && !(origin.publisher === 'official_gazette' && gazette)) {
    return {
      ok: false,
      message: 'origin.url is required; a text taken from a printed Công báo issue may give gazette (the issue) instead',
    };
  }
  return { ok: true };
}

export function assertOrigin(check: OriginCheck) {
  if (!check.ok) throw new AppError(check.message!, 400, true, 'LEGAL_ORIGIN_REQUIRED');
}

export function checkDocumentNumber(
  entered: string | null | undefined,
  detected: string | null | undefined,
  textKind: string | null | undefined,
): DocumentNumberCheck {
  const base = { entered: entered ?? undefined, detected: detected ?? undefined };
  if (!entered || !detected) return { ...base, result: 'not_checked' };
  if (normalizeNumber(entered) === normalizeNumber(detected)) return { ...base, result: 'match' };
  if (textKind === 'consolidated' || CONSOLIDATED_NUMBER_RE.test(detected)) {
    return {
      ...base,
      result: 'consolidated_number',
      message: `The file is numbered ${detected}, not ${entered}; this is expected for a consolidated text`,
    };
  }
  return { ...base, result: 'mismatch', message: `The file is numbered ${detected}, but the legal source is ${entered}` };
}

export function assertDocumentNumber(check: DocumentNumberCheck) {
  if (check.result !== 'mismatch') return;
  throw new AppError(check.message!, 400, true, 'LEGAL_DOCUMENT_NUMBER_MISMATCH', {
    entered: check.entered,
    detected: check.detected,
  });
}

export const documentNumberWarnings = (check: DocumentNumberCheck) =>
  check.result === 'consolidated_number' && check.message ? [check.message] : [];

export interface AnchorChunk {
  articleNumber?: number | null;
  chunkText: string;
}

export type AnchorFailureReason = 'missing_article' | 'missing_text';

export interface AnchorFailure {
  reason: AnchorFailureReason;
  article: number;
  clause?: number;
  verifyText: string;
  checks: string[];
  message: string;
}

export interface AnchorCheck {
  result: 'ok' | 'failed' | 'not_applicable';
  checked: number;
  failures: AnchorFailure[];
}

const normalizeForMatch = normalizeLegalPhrase;

export async function checkAnchors(
  sourceCode: string | null | undefined,
  chunks: AnchorChunk[],
  { requireArticles = false }: { requireArticles?: boolean } = {},
): Promise<AnchorCheck> {
  const anchors = (await getActiveCriteriaSet()).anchorsForSource(sourceCode);
  if (anchors.length === 0) return { result: 'not_applicable', checked: 0, failures: [] };

  let checked = 0;
  const failures: AnchorFailure[] = [];
  for (const anchor of anchors) {
    const articleText = chunks
      .filter((chunk) => chunk.articleNumber === anchor.article)
      .map((chunk) => normalizeForMatch(chunk.chunkText))
      .join(' ');
    if (!articleText) {
      if (!requireArticles) continue;
      checked++;
      failures.push({
        ...anchor,
        reason: 'missing_article',
        message: `Điều ${anchor.article} is missing from the file, but criteria set checks ${anchor.checks.join(', ')} cite it; the file may be incomplete or misread. If the law really dropped this article, update the criteriaSet first.`,
      });
      continue;
    }
    checked++;
    if (articleText.includes(normalizeForMatch(anchor.verifyText))) continue;
    failures.push({
      ...anchor,
      reason: 'missing_text',
      message: `Điều ${anchor.article} does not contain "${anchor.verifyText}", which criteria set checks ${anchor.checks.join(', ')} rely on; the file may be an outdated or misread text. If the law really changed, update the criteriaSet first.`,
    });
  }
  if (checked === 0) return { result: 'not_applicable', checked, failures };
  return { result: failures.length ? 'failed' : 'ok', checked, failures };
}

export function assertAnchors(check: AnchorCheck) {
  if (check.result !== 'failed') return;
  const articles = [...new Set(check.failures.map((failure) => failure.article))];
  const missing = new Set(check.failures.filter((failure) => failure.reason === 'missing_article').map((failure) => failure.article));
  throw new AppError(
    `Có ${articles.length} điều thiếu hoặc không chứa nội dung mà bộ tiêu chí rà soát cần dùng: ${articles
      .map((article) =>
        missing.has(article)
          ? `Điều ${article} (không có trong tệp)`
          : `Điều ${article} ("${check.failures.find((failure) => failure.article === article)!.verifyText}")`,
      )
      .join(', ')}`,
    400,
    true,
    'LEGAL_ANCHOR_MISMATCH',
    { failures: check.failures },
  );
}

export const anchorWarnings = (check: AnchorCheck) => check.failures.map((failure) => failure.message);

export type CrossCheckResult = 'same' | 'different' | 'not_required' | 'missing_reference';

export interface CrossCheck {
  result: CrossCheckResult;
  required: boolean;
  referenceOrigin?: OriginCheck;
  sameFile?: boolean;
  compared: number;
  differing: number;
  differences: ArticleDifference[];
  onlyInReference: number;
}

export interface CrossCheckInput {
  mainOrigin?: OriginLike | null;
  mainArticles: LegalArticleText[];
  reference?: { articles: LegalArticleText[]; origin?: OriginLike | null; sameFile: boolean };
}

const MAX_REPORTED_DIFFERENCES = 50;
const MAX_NAMED_DIFFERENCES = 10;

export const referenceRequired = (origin: OriginLike | null | undefined) => origin?.publisher === 'other';

export function checkCrossReference({ mainOrigin, mainArticles, reference }: CrossCheckInput): CrossCheck {
  const required = referenceRequired(mainOrigin);
  if (!reference) {
    return {
      result: required ? 'missing_reference' : 'not_required',
      required,
      compared: 0,
      differing: 0,
      differences: [],
      onlyInReference: 0,
    };
  }
  const comparison = compareArticles(mainArticles, reference.articles);
  return {
    result: comparison.differences.length ? 'different' : 'same',
    required,
    referenceOrigin: checkOrigin(reference.origin),
    sameFile: reference.sameFile,
    ...comparison,
    differing: comparison.differences.length,
    differences: comparison.differences.slice(0, MAX_REPORTED_DIFFERENCES),
  };
}

export function assertCrossReference(check: CrossCheck, acknowledged?: boolean) {
  if (check.result === 'missing_reference') {
    throw new AppError(
      'Văn bản lấy từ trang không chính thức. Vui lòng gửi kèm tệp tham chiếu cùng nội dung lấy từ nguồn khác và ghi rõ nguồn của tệp tham chiếu.',
      400,
      true,
      'LEGAL_REFERENCE_REQUIRED',
    );
  }
  if (check.sameFile) {
    throw new AppError('Tệp tham chiếu trùng với tệp chính. Vui lòng chọn tệp từ nguồn khác.', 400, true, 'LEGAL_REFERENCE_SAME_FILE');
  }
  if (check.referenceOrigin && !check.referenceOrigin.ok) {
    throw new AppError(`Nguồn tệp tham chiếu: ${check.referenceOrigin.message}`, 400, true, 'LEGAL_ORIGIN_REQUIRED');
  }
  if (check.result === 'different' && !acknowledged) {
    throw new AppError(
      `Có ${check.differing} điều khác với tệp tham chiếu. Vui lòng kiểm tra và xác nhận nếu vẫn giữ nội dung này.`,
      409,
      true,
      'LEGAL_REFERENCE_DIFFERS',
      { differences: check.differences, differing: check.differing, compared: check.compared },
    );
  }
}

export function crossCheckWarnings(check: CrossCheck): string[] {
  if (check.result !== 'different') return [];
  const named = check.differences.slice(0, MAX_NAMED_DIFFERENCES).map((d) => d.article).join(', ');
  const more = check.differing > MAX_NAMED_DIFFERENCES ? ', ...' : '';
  return [`Có ${check.differing} điều khác với tệp tham chiếu và đã được giữ lại có chủ đích: ${named}${more}`];
}
