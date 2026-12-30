import { requirePermission } from "@/lib/auth/access";
import { CriteriaSetReleases } from "@/components/criteria-sets/criteria-set-releases";

export default async function CriteriaSetReleasesPage() {
  await requirePermission("management");
  return <CriteriaSetReleases />;
}
