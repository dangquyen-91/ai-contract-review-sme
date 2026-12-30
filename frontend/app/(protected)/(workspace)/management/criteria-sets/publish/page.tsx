import { requirePermission } from "@/lib/auth/access";
import { CriteriaSetPublish } from "@/components/criteria-sets/criteria-set-publish";

export default async function CriteriaSetPublishPage() {
  await requirePermission("management");
  return <CriteriaSetPublish />;
}
