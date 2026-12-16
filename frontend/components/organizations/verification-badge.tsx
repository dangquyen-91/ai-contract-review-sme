import { Badge } from "@/components/ui/badge";
import { verificationStatuses } from "@/lib/organizations/verification";
import type { OrganizationVerificationStatus } from "@/types/organization";

export function VerificationBadge({ status }: { status: OrganizationVerificationStatus }) {
  const { label, tone } = verificationStatuses[status];
  return <Badge variant={tone}>{label}</Badge>;
}
