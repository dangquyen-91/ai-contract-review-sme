// Turns the plain share summary into a ready-to-send business email (mailto: is plain text only).

const BASE_SUBJECT = "Tóm tắt rà soát hợp đồng";
// Webmail handlers (Gmail in Chrome/Brave/Edge) receive the mailto: link percent-encoded a second time
// inside their own URL (…?extsrc=mailto&url=%s), and Google rejects URLs past ~16,400 characters with 400.
// Measure that doubly encoded form and leave headroom for the handler prefix and redirects.
// This also keeps the link far below the 32,767-character Windows limit for desktop mail apps.
const HANDLER_URL_MAX_LENGTH = 15000;
const fits = (href: string) => encodeURIComponent(href).length <= HANDLER_URL_MAX_LENGTH;
const TRUNCATED_NOTE = "…(Phần còn lại đã được sao chép, vui lòng dán tiếp vào đây.)";
const TITLE_LINE = /^TÓM TẮT RÀ SOÁT HỢP ĐỒNG$/i;
const REFERENCE_LINE = /^Mã tham chiếu:/i;
const DISCLAIMER_LINE = /không thay thế ý kiến tư vấn pháp lý\.?$/i;
const PLACEHOLDER = /\[(?:[A-Z]+(?:_[A-Z]+)*_\d+|Thông tin cá nhân)\]/;

export type MailDraft = { subject: string; body: string; href: string; truncated: boolean };

function contractTypeOf(text: string) {
  return text.match(/^Loại hợp đồng:\s*(.+)$/m)?.[1].trim() ?? "";
}

// "11:15:12 29/12/2026" -> "11:15, ngày 29/12/2026"
function readableTime(value: string) {
  const match = value.trim().match(/^(\d{1,2}:\d{2})(?::\d{2})?\s+(\d{1,2}\/\d{1,2}\/\d{4})$/);
  return match ? `${match[1]}, ngày ${match[2]}` : value.trim();
}

/** The summary content, tidied for an outside reader. Works on edited text too: unknown lines pass through. */
export function formatSummaryForEmail(text: string) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length && !lines[0].trim()) lines.shift();
  if (lines.length && TITLE_LINE.test(lines[0].trim())) lines.shift();

  const kept = lines.filter((line) => !REFERENCE_LINE.test(line.trim()) && !DISCLAIMER_LINE.test(line.trim()));
  // The block before the first blank line holds "key: value" facts about the contract.
  const firstBlank = kept.findIndex((line) => !line.trim());
  const head = firstBlank === -1 ? kept : kept.slice(0, firstBlank);
  const rest = firstBlank === -1 ? [] : kept.slice(firstBlank);
  const isFactBlock = head.length > 0 && head.every((line) => /^[^:•\d][^:]{0,40}:\s*\S/.test(line.trim()));

  const facts = isFactBlock
    ? ["THÔNG TIN HỢP ĐỒNG", ...head.map((line) => {
        const [key, ...value] = line.trim().split(":");
        const joined = value.join(":").trim();
        return /^Cập nhật phân tích$/i.test(key.trim())
          ? `• Thời điểm phân tích: ${readableTime(joined)}`
          : `• ${key.trim()}: ${joined}`;
      })]
    : head;

  return [...facts, ...rest].join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function composeEmail(content: string, hasPlaceholders: boolean) {
  return [
    "Kính gửi Anh/Chị,",
    "",
    "Xin gửi Anh/Chị bản tóm tắt kết quả rà soát hợp đồng để tham khảo. Các nội dung chính như sau:",
    "",
    content,
    "",
    "Anh/Chị vui lòng xem xét và phản hồi nếu có ý kiến về các điểm nêu trên.",
    "",
    "Trân trọng,",
    "",
    "",
    "──────────",
    "Lưu ý: Bản tóm tắt được tạo với sự hỗ trợ của AI trên LawScan, chỉ mang tính tham khảo và không thay thế ý kiến tư vấn pháp lý.",
    ...(hasPlaceholders
      ? ["Một số thông tin nhạy cảm đã được thay bằng ký hiệu trong ngoặc vuông, ví dụ [ORG_1], để bảo mật."]
      : []),
  ].join("\n");
}

export function buildMailDraft(text: string): MailDraft {
  const contractType = contractTypeOf(text);
  const subject = contractType ? `${BASE_SUBJECT} – ${contractType}` : BASE_SUBJECT;
  const prefix = `mailto:?subject=${encodeURIComponent(subject)}&body=`;
  const content = formatSummaryForEmail(text);
  const hasPlaceholders = PLACEHOLDER.test(content);
  const draft = (body: string, truncated: boolean): MailDraft => ({
    subject, body, href: prefix + encodeURIComponent(body), truncated,
  });

  const full = composeEmail(content, hasPlaceholders);
  if (fits(prefix + encodeURIComponent(full))) return draft(full, false);

  // Only the summary content is shortened; greeting, closing and notes always stay.
  // Cut by code point so an emoji is never split into a lone surrogate (encodeURIComponent throws on those).
  const chars = Array.from(content);
  const bodyOf = (count: number) =>
    composeEmail(`${chars.slice(0, count).join("").trimEnd()}\n\n${TRUNCATED_NOTE}`, hasPlaceholders);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(prefix + encodeURIComponent(bodyOf(middle)))) low = middle;
    else high = middle - 1;
  }
  // End on a whole line (or at least a whole word) instead of in the middle of one.
  const kept = chars.slice(0, low).join("");
  const lineEnd = kept.lastIndexOf("\n");
  const wordEnd = kept.lastIndexOf(" ");
  const end = lineEnd > 0 ? lineEnd : wordEnd > 0 ? wordEnd : kept.length;
  return draft(composeEmail(`${kept.slice(0, end).trimEnd()}\n\n${TRUNCATED_NOTE}`, hasPlaceholders), true);
}
