import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/access";
import { PageHeading } from "@/components/ui/page-heading";
import { AuditLogViewer } from "@/components/admin-operations/audit-log-viewer";

export const metadata: Metadata = {
  title: "Nhật ký hoạt động | LawScan",
  robots: { index: false, follow: false },
};

/** Who did what in the organization, for its Owner. */
export default async function OrganizationActivityPage() {
  const { user } = await requirePermission("members");
  return (
    <>
      <PageHeading
        eyebrow="Quản lý tổ chức"
        title="Nhật ký hoạt động"
        description="Ai đã tải lên, rà soát, soạn hay xóa hợp đồng; ai được mời, tham gia hoặc bị xóa khỏi tổ chức; việc xác thực doanh nghiệp, chính sách rà soát, gói dịch vụ và thanh toán."
      />
      <AuditLogViewer organizationId={user.orgId ?? undefined} />
    </>
  );
}
