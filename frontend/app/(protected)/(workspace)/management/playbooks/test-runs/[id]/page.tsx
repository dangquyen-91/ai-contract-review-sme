import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/access";
import { PlaybookTestRunDetail } from "@/components/playbooks/playbook-test-run";

export default async function PlaybookTestRunPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("management");
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return <PlaybookTestRunDetail id={id} />;
}
