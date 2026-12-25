import { requirePermission } from "@/lib/auth/access";
import type { Metadata } from "next";
import { ReviewPolicyPage } from "@/components/review-policy/review-policy-page";

export const metadata: Metadata = { title: "Chính sách rà soát | LawScan" };

export default async function ReviewPolicyRoute() {
  await requirePermission("reviewPolicy");
  return <ReviewPolicyPage />;
}
