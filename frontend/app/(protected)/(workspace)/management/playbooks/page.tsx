import { requirePermission } from "@/lib/auth/access";
import { PlaybookOverview } from "@/components/playbooks/playbook-overview";

export default async function PlaybooksPage() {
  await requirePermission("management");
  return <PlaybookOverview />;
}
