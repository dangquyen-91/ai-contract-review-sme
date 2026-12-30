import { requirePermission } from "@/lib/auth/access";
import { CriteriaSetLegalCheckPage } from "@/components/criteria-sets/criteria-set-legal-check";

export default async function CriteriaSetLegalCheckRoute() {
  await requirePermission("management");
  return <CriteriaSetLegalCheckPage />;
}
