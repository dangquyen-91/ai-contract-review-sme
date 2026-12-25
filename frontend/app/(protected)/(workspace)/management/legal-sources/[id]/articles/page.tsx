import { requirePermission } from "@/lib/auth/access";
import { notFound } from "next/navigation";
import { LegalSourceReader } from "@/components/legal-sources/legal-source-reader";

export default async function LegalSourceArticlesPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("management");
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  return <LegalSourceReader id={id} />;
}
