"use client";

import { useContractProfiles } from "@/hooks/contracts/use-contracts";
import type { LegalSource } from "@/types/legal-sources";

export function LegalSourceContractTypes({ source }: { source: LegalSource }) {
  const profiles = useContractProfiles();
  const codes = source.contractTypes ?? [];

  if (!codes.length) {
    if (source.inCatalog !== false) return null;
    return (
      <p className="text-ui-meta text-amber-800">
        Văn bản chưa gắn với loại hợp đồng nào nên hệ thống chỉ tra cứu nó khi kho chưa có luật chính của hợp đồng đang rà soát.
        Bấm “Sửa thông tin” và chọn loại hợp đồng áp dụng để dùng văn bản này khi rà soát.
      </p>
    );
  }

  const names = codes.map((code) => profiles.data?.find((profile) => profile.code === code)?.name ?? code);
  return (
    <p className="text-ui-meta text-muted-foreground">
      Dùng làm căn cứ khi rà soát, hỏi đáp và soạn hợp đồng cho:{" "}
      <span className="font-medium text-card-foreground">{names.join(", ")}</span>.
    </p>
  );
}
