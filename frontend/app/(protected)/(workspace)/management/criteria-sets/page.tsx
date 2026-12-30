import { requirePermission } from "@/lib/auth/access";
import { CriteriaSetOverview } from "@/components/criteria-sets/criteria-set-overview";

export default async function CriteriaSetsPage() {
  await requirePermission("management");
  return <CriteriaSetOverview />;
}
