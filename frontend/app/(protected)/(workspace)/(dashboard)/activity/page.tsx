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
        description="Ai đã tải lên, rà soát, soạn, tải xuống hay xóa hợp đồng; ai được mời hoặc rời tổ chức; các thay đổi về gói và thanh toán."
      />
      <AuditLogViewer organizationId={user.orgId ?? undefined} />
    </>
  );
}
