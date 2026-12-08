"use client";

import { Badge } from "@/components/ui/badge";
import { useContractProfiles } from "@/hooks/contracts/use-contracts";
import { useLegalSourceCatalog } from "@/hooks/legal-sources/use-legal-sources";
import type { ContractProfile } from "@/types/contracts";
import { LegalSourceFieldGroup } from "./legal-source-dialog-layout";

function useBuiltInContractTypes(sourceCode?: string) {
  const catalog = useLegalSourceCatalog();
  const code = sourceCode?.trim().toLowerCase() ?? "";
  const entry = catalog.data?.find((item) => item.code === code);
  return entry ? entry.usedByProfiles.map((profile) => profile.code) : [];
}

function BuiltInContractTypes({ profiles }: { profiles: ContractProfile[] }) {
  return (
    <div className="grid gap-2 text-ui sm:col-span-2">
      <span>Đã áp dụng sẵn</span>
      <div className="flex flex-wrap gap-2">
        {profiles.map((profile) => (
          <Badge key={profile.code} variant="info" className="px-3 py-1 text-ui-meta">
            {profile.name}
          </Badge>
        ))}
      </div>
    </div>
  );
}

function ExtraContractTypes({ profiles, defaultValues, label }: { profiles: ContractProfile[]; defaultValues: string[]; label?: string }) {
  return (
    <div className="grid gap-2 text-ui sm:col-span-2">
      {label && <span>{label}</span>}
      <div className="grid gap-3 sm:grid-cols-2">
        {profiles.map((profile) => (
          <label
            key={profile.code}
            className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-card px-3 text-ui has-[:checked]:border-primary/40 has-[:checked]:bg-accent"
          >
            <input
              type="checkbox"
              name="contractTypes"
              value={profile.code}
              defaultChecked={defaultValues.includes(profile.code)}
              className="size-4 shrink-0 accent-primary"
            />
            <span className="min-w-0 break-words">{profile.name}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function LegalSourceContractTypesField({ sourceCode, defaultValues = [] }: { sourceCode?: string; defaultValues?: string[] }) {
  const profiles = useContractProfiles();
  const builtInCodes = useBuiltInContractTypes(sourceCode);
  const builtIn = profiles.data?.filter((profile) => builtInCodes.includes(profile.code)) ?? [];
  const extra = profiles.data?.filter((profile) => !builtInCodes.includes(profile.code)) ?? [];
  const description = builtIn.length
    ? "Mã nguồn này có trong danh mục nên đã tự áp dụng cho các loại hợp đồng bên dưới."
    : "Chọn các loại hợp đồng dùng văn bản này làm căn cứ khi rà soát, hỏi đáp và soạn hợp đồng, bên cạnh các luật có sẵn của loại hợp đồng đó.";

  return (
    <LegalSourceFieldGroup title="Áp dụng khi rà soát" description={description}>
      {profiles.isPending && (
        <p role="status" className="text-ui-meta text-muted-foreground sm:col-span-2">Đang tải loại hợp đồng…</p>
      )}
      {profiles.isError && (
        <p role="alert" className="text-ui-meta text-destructive sm:col-span-2">
          Không tải được danh sách loại hợp đồng. {profiles.error.message}
          {defaultValues.length > 0 && " Các loại đã chọn trước đó được giữ nguyên."}
        </p>
      )}
      {!profiles.data && defaultValues.map((code) => <input key={code} type="hidden" name="contractTypes" value={code} />)}
      {builtIn.length > 0 && <BuiltInContractTypes profiles={builtIn} />}
      {extra.length > 0 && (
        <ExtraContractTypes
          profiles={extra}
          defaultValues={defaultValues}
          label={builtIn.length ? "Dùng thêm cho (không bắt buộc)" : undefined}
        />
      )}
    </LegalSourceFieldGroup>
  );
}
