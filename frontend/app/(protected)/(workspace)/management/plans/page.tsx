import { requirePermission } from "@/lib/auth/access";
import { PageHeading } from "@/components/ui/page-heading";
import { PlanCatalogManagement } from "@/components/management/plan-catalog-management";

export const metadata = { title: "Quản lý gói dịch vụ | LawScan" };

export default async function ManagerPlansPage() {
  await requirePermission("management");
  return (
    <>
      <PageHeading
        eyebrow="Quản lý"
        title="Quản lý gói dịch vụ"
        description="Điều chỉnh giá, hạn mức lượt dùng và số thành viên của các gói dịch vụ và gói mua thêm lượt."
      />
      <PlanCatalogManagement />
    </>
  );
}
