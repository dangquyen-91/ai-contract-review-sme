import type { AiFeature, AiKeyState, AiUsageReport } from "@/types/admin-operations";

export const aiFeatureLabels: Record<AiFeature, string> = {
  analysis: "Rà soát hợp đồng",
  chat: "Hỏi đáp AI",
  drafting: "Soạn thảo AI",
  content: "Kho luật và bộ tiêu chí",
  other: "Khác",
};

export const aiKeyStates: Record<AiKeyState, { label: string; tone: "success" | "warning" | "danger" }> = {
  ok: { label: "Đang hoạt động", tone: "success" },
  limited: { label: "Bị giới hạn", tone: "warning" },
  invalid: { label: "Không dùng được", tone: "danger" },
};

export type AiAlert = { tone: "warning" | "danger"; title: string; detail: string };

/** What the Administrator should act on, most serious first. */
export function aiUsageAlerts({ key, budget, otherKeysFailing, unpricedModels }: AiUsageReport): AiAlert[] {
  const alerts: AiAlert[] = [];
  if (!key.configured)
    alerts.push({ tone: "danger", title: "Máy chủ chưa có khóa Gemini", detail: "Thêm GEMINI_API_KEY trên máy chủ rồi khởi động lại backend." });
  else if (key.state === "invalid")
    alerts.push({ tone: "danger", title: "Khóa Gemini không dùng được", detail: "Mọi tính năng AI đang lỗi. Thay GEMINI_API_KEY trên máy chủ rồi khởi động lại backend." });
  else if (key.state === "limited")
    alerts.push({ tone: "warning", title: "Khóa Gemini đang bị giới hạn", detail: "Google từ chối vì hết hạn mức hoặc gọi quá nhanh. Kiểm tra hạn mức trong Google AI Studio." });
  for (const other of otherKeysFailing)
    alerts.push({
      tone: "warning",
      title: `Một máy chủ khác dùng khóa …${other.last4} đang lỗi`,
      detail: `Trạng thái: ${aiKeyStates[other.state].label.toLowerCase()}. Tác vụ do máy chủ đó xử lý có thể thất bại.`,
    });
  if (budget.level === "exceeded")
    alerts.push({ tone: "danger", title: "Chi phí AI đã vượt ngân sách tháng", detail: `Đã dùng ${percentText(budget.usedPercent)} ngân sách. AI vẫn chạy bình thường; hãy kiểm tra hoặc tăng ngân sách.` });
  else if (budget.level === "warning")
    alerts.push({ tone: "warning", title: "Chi phí AI sắp chạm ngân sách tháng", detail: `Đã dùng ${percentText(budget.usedPercent)} ngân sách.` });
  if (unpricedModels.length)
    alerts.push({ tone: "warning", title: "Có mô hình chưa có đơn giá", detail: `Chưa tính chi phí cho ${unpricedModels.join(", ")}, nên chi phí thật cao hơn số hiển thị.` });
  return alerts;
}

export const percentText = (value: number | null) => (value === null ? "—" : `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`);
export const vndText = (value: number) => `${value.toLocaleString("vi-VN")} ₫`;
export const tokenText = (value: number) => value.toLocaleString("vi-VN");

/** The budget typed by the Administrator: null clears it, undefined is not a valid amount. */
export function parseBudget(text: string): number | null | undefined {
  const digits = text.replace(/[.\s₫đ]/g, "");
  if (!digits) return null;
  if (!/^\d+$/.test(digits)) return undefined;
  const amount = Number(digits);
  return amount >= 1000 && amount <= 1_000_000_000 ? amount : undefined;
}
