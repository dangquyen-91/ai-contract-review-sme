import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/access";
import { CriteriaSetTestRunDetail } from "@/components/criteria-sets/criteria-set-test-run";

export default async function CriteriaSetTestRunPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("management");
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return <CriteriaSetTestRunDetail id={id} />;
}
