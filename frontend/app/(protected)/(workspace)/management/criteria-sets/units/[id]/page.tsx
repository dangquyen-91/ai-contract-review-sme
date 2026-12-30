import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/access";
import { CriteriaSetUnitEditor } from "@/components/criteria-sets/editor/criteria-set-unit-editor";

export default async function CriteriaSetUnitPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("management");
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return <CriteriaSetUnitEditor id={id} />;
}
