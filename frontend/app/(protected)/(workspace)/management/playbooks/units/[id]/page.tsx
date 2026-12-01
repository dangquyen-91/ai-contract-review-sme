import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/access";
import { PlaybookUnitEditor } from "@/components/playbooks/editor/playbook-unit-editor";

export default async function PlaybookUnitPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("management");
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return <PlaybookUnitEditor id={id} />;
}
