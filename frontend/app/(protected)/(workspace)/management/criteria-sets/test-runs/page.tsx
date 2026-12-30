import { requirePermission } from "@/lib/auth/access";
import { CriteriaSetTestRuns } from "@/components/criteria-sets/criteria-set-test-runs";

export default async function CriteriaSetTestRunsPage() {
  await requirePermission("management");
  return <CriteriaSetTestRuns />;
}
