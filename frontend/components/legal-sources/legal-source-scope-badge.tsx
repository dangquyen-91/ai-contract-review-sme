import { Badge } from "@/components/ui/badge";
import type { LegalSource } from "@/types/legal-sources";

export function LegalSourceScopeBadge({ source, className }: { source: LegalSource; className?: string }) {
  if (source.inCatalog !== false) return null;
  if (source.contractTypes?.length) {
    return <Badge variant="info" className={className}>Luật bổ sung</Badge>;
  }
  return <Badge variant="warning" className={className}>Chưa gắn loại hợp đồng</Badge>;
}
