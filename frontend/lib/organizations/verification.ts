import type { OrganizationVerificationStatus } from "@/types/organization";

export const verificationStatuses: Record<OrganizationVerificationStatus, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  unverified: { label: "Chưa xác thực", tone: "neutral" },
  pending: { label: "Chờ duyệt", tone: "warning" },
  verified: { label: "Đã xác thực", tone: "success" },
  rejected: { label: "Bị từ chối", tone: "danger" },
};

export const licenseTypes = ["application/pdf", "image/png", "image/jpeg"];
export const licenseMaxBytes = 10 * 1024 * 1024;

/** Why this file cannot be sent as a business license, or null when it can. */
export function licenseFileError(file: { type: string; size: number }) {
  if (!licenseTypes.includes(file.type)) return "Giấy phép kinh doanh phải là tệp PDF, PNG hoặc JPG.";
  if (file.size === 0) return "Tệp không có nội dung.";
  if (file.size > licenseMaxBytes) return "Tệp tối đa 10 MB.";
  return null;
}

export const licenseUrl = (organizationId: string) => `/api/organizations/${organizationId}/verification/document`;
