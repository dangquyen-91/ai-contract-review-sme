import { requirePermission } from "@/lib/auth/access";
import { PlaybookTestRuns } from "@/components/playbooks/playbook-test-runs";

export default async function PlaybookTestRunsPage() {
  await requirePermission("management");
  return <PlaybookTestRuns />;
}
