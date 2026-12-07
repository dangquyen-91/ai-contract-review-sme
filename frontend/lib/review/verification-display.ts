export const verificationStatuses = {
  requested: { label: "Đang chờ chuyên gia tiếp nhận", tone: "border-blue-200 bg-blue-50 text-blue-950" },
  in_progress: { label: "Chuyên gia đang kiểm tra", tone: "border-blue-200 bg-blue-50 text-blue-950" },
  approved: { label: "Đã được chuyên gia kiểm tra", tone: "border-emerald-200 bg-emerald-50 text-emerald-950" },
  returned: { label: "Chuyên gia đã trả lại yêu cầu", tone: "border-amber-200 bg-amber-50 text-amber-950" },
};

export function verificationDate(value?: string) {
  if (!value) return "Chưa có thời gian";
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? `${date.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} (GMT+7)`
    : "Chưa có thời gian";
}

function uniqueRange(text: string, quote?: string | null) {
  const value = quote?.trim();
  if (!value) return null;
  const start = text.indexOf(value);
  if (start < 0 || text.indexOf(value, start + value.length) >= 0) return null;
  return { start, end: start + value.length };
}

/**
 * Locates a clause in the expert's full (unmasked) text by a unique exact quote
 * or heading. Masked clause offsets never apply to the full document.
 */
export function clauseRangeInText(text: string, clause: { text?: string | null; title?: string | null }) {
  return uniqueRange(text, clause.text) ?? uniqueRange(text, clause.title);
}

export function verificationClauseLabel(clause: { index: number; title?: string | null }) {
  return clause.title?.trim() || (clause.index === 0
    ? "Phần đầu hợp đồng (chưa có tiêu đề)"
    : `Điều khoản ${clause.index}`);
}
