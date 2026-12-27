import { requirePermission } from "@/lib/auth/access";
import { PageHeading } from "@/components/ui/page-heading";
import { AiJobMonitor } from "@/components/admin-operations/ai-job-monitor";

export default async function AiJobsPage() {
  await requirePermission("admin");
  return (
    <>
      <PageHeading
        eyebrow="Vận hành"
        title="Giám sát AI"
        description="Hàng đợi, tác vụ bị treo, nguyên nhân lỗi, trạng thái khóa Gemini và chi phí AI trên toàn hệ thống."
      />
      <AiJobMonitor />
    </>
  );
}
