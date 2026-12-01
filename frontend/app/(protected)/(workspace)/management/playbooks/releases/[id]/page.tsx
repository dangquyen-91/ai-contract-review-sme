import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/access";
import { PlaybookReleaseDetail } from "@/components/playbooks/playbook-release";

export default async function PlaybookReleasePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("management");
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return <PlaybookReleaseDetail id={id} />;
}
