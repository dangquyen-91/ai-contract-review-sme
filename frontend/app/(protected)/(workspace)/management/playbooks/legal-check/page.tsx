import { requirePermission } from "@/lib/auth/access";
import { PlaybookLegalCheckPage } from "@/components/playbooks/playbook-legal-check";

export default async function PlaybookLegalCheckRoute() {
  await requirePermission("management");
  return <PlaybookLegalCheckPage />;
}
