import { requirePermission } from "@/lib/auth/access";
import { PlaybookPublish } from "@/components/playbooks/playbook-publish";

export default async function PlaybookPublishPage() {
  await requirePermission("management");
  return <PlaybookPublish />;
}
