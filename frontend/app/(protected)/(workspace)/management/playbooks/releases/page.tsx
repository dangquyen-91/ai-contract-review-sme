import { requirePermission } from "@/lib/auth/access";
import { PlaybookReleases } from "@/components/playbooks/playbook-releases";

export default async function PlaybookReleasesPage() {
  await requirePermission("management");
  return <PlaybookReleases />;
}
