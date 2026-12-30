import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/access";
import { CriteriaSetReleaseDetail } from "@/components/criteria-sets/criteria-set-release";

export default async function CriteriaSetReleasePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("management");
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return <CriteriaSetReleaseDetail id={id} />;
}
