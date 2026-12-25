import { requirePermission } from "@/lib/auth/access";
import { PageHeading } from "@/components/ui/page-heading";
import { ExpertFeedbackManagement } from "@/components/management/expert-feedback-management";

export const metadata = { title: "Đánh giá chuyên gia | LawScan" };

export default async function ManagerExpertFeedbackPage() {
  await requirePermission("management");
  return (
    <>
      <PageHeading
        eyebrow="Quản lý"
        title="Đánh giá chuyên gia"
        description="Theo dõi mức độ hài lòng của khách hàng sau mỗi lần chuyên gia xác minh."
      />
      <ExpertFeedbackManagement />
    </>
  );
}
