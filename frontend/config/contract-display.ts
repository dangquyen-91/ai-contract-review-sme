import type { ContractStatus } from "@/types/contracts";

export const contractTypeLabels: Record<string, string> = {
  sales: "Mua bán hàng hóa",
  service: "Cung ứng dịch vụ",
  labor: "Hợp đồng lao động",
  office_lease: "Thuê văn phòng",
  housing_purchase: "Mua bán nhà ở",
  life_insurance: "Bảo hiểm nhân thọ",
};

export const businessTypeLabels: Record<string, string> = {
  sales: "Hợp đồng mua bán hàng hóa",
  labor: "Hợp đồng lao động",
  service: "Hợp đồng cung cấp dịch vụ",
  office_lease: "Hợp đồng thuê văn phòng, mặt bằng",
};

export const personalTypeLabels: Record<string, string> = {
  life_insurance: "Hợp đồng bảo hiểm nhân thọ",
  housing_purchase: "Hợp đồng mua bán bất động sản",
  labor: "Hợp đồng lao động",
};

export function reviewableTypeLabels(personal: boolean) {
  return personal ? personalTypeLabels : businessTypeLabels;
}

export const contractStatusLabels: Record<ContractStatus, string> = {
  uploaded: "Đã tải lên",
  processing: "AI đang xử lý",
  reviewed: "Đã rà soát",
  archived: "Lưu trữ",
  unsupported: "Chưa hỗ trợ",
};

export const contractStatusClasses: Record<ContractStatus, string> = {
  uploaded: "text-[#53677f] bg-[#eef2f6]",
  processing: "text-[#1557ae] bg-[#e7f0ff]",
  reviewed: "text-[#206c59] bg-[#e8f5f1]",
  archived: "text-[#6a7280] bg-[#eff1f3]",
  unsupported: "text-[#875a00] bg-[#fff4dc]",
};

export const contractStatusTones: Record<ContractStatus, "neutral" | "info" | "success"> = {
  uploaded: "neutral", processing: "info", reviewed: "success", archived: "neutral", unsupported: "neutral",
};

const fileFormatByMime: Record<string, string> = {
  "application/pdf": "PDF",
  "application/msword": "DOC",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
};

const fileFormatByExtension: Record<string, string> = {
  pdf: "PDF", doc: "DOC", docx: "DOCX", png: "Ảnh", jpg: "Ảnh", jpeg: "Ảnh", webp: "Ảnh",
};

export function contractFileFormat(mimeType?: string | null, fileName?: string | null) {
  if (mimeType?.startsWith("image/")) return "Ảnh";
  if (mimeType && fileFormatByMime[mimeType]) return fileFormatByMime[mimeType];
  const extension = fileName?.split(".").pop()?.toLowerCase();
  return (extension && fileFormatByExtension[extension]) || "Khác";
}

export function formatContractDate(value: string) {
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
}
