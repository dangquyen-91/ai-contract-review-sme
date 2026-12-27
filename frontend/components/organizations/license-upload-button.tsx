"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSubmitVerification } from "@/hooks/organizations/use-organizations";
import { licenseFileError, licenseTypes } from "@/lib/organizations/verification";
import type { OrganizationVerificationStatus } from "@/types/organization";

/** Lets the Owner pick the business license and sends it right away. */
export function LicenseUploadButton({ organizationId, status }: { organizationId: string; status: OrganizationVerificationStatus }) {
  const input = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const mutation = useSubmitVerification(organizationId);
  const error = fileError ?? mutation.error?.message;

  async function send(file: File) {
    mutation.reset();
    const problem = licenseFileError(file);
    setFileError(problem);
    if (problem) return;
    try {
      await mutation.mutateAsync(file);
      toast.success("Đã gửi giấy phép kinh doanh. Vui lòng chờ duyệt.");
    } catch {
      /* Mutation error is displayed below. */
    }
  }

  return (
    <div className="grid max-w-xs justify-items-start gap-2">
      <input
        ref={input}
        type="file"
        hidden
        accept={licenseTypes.join(",")}
        aria-label="Tệp giấy phép kinh doanh"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void send(file);
        }}
      />
      <Button size="sm" variant={status === "pending" ? "outline" : "default"} loading={mutation.isPending} onClick={() => input.current?.click()}>
        <Upload aria-hidden="true" />{status === "unverified" ? "Gửi giấy phép" : "Gửi lại giấy phép"}
      </Button>
      {error && <p role="alert" className="m-0 text-sm text-destructive">{error}</p>}
    </div>
  );
}
