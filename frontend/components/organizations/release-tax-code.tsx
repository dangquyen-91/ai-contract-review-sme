"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useReleaseTaxCode } from "@/hooks/organizations/use-organizations";
import type { Organization } from "@/types/organization";

/** A Manager takes the tax code back when the organization impersonates another company. */
export function ReleaseTaxCode({ organization, onReleased }: { organization: Organization; onReleased: (organization: Organization) => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const mutation = useReleaseTaxCode(organization.id);
  const { taxCode } = organization;
  if (!taxCode) return null;

  async function release(code: string) {
    try {
      const updated = await mutation.mutateAsync({ taxCode: code, reason: reason.trim() });
      toast.success("Đã thu hồi mã số thuế. Doanh nghiệp khác có thể đăng ký mã này.");
      onReleased(updated);
    } catch {
      /* Mutation error is displayed below. */
    }
  }

  return (
    <section aria-label="Thu hồi mã số thuế" className="rounded-xl border border-destructive/25 p-4">
      <h3 className="text-sm font-semibold">Mạo danh doanh nghiệp khác?</h3>
      <p className="mt-1 text-sm leading-6 text-slate-600">
        Thu hồi mã số thuế <strong className="font-mono">{taxCode}</strong> để doanh nghiệp thật đăng ký.
        Tổ chức này mất xác thực và chủ tổ chức không đăng ký lại mã này được.
      </p>
      {open && (
        <label className="mt-3 grid gap-2 text-sm">
          Lý do thu hồi mã số thuế *
          <textarea
            value={reason}
            maxLength={500}
            rows={3}
            disabled={mutation.isPending}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Chủ tổ chức sẽ thấy lý do này."
            className="w-full rounded-lg border border-input bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          />
        </label>
      )}
      {mutation.error && <p role="alert" className="mt-3 text-sm text-destructive">{mutation.error.message}</p>}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        {open ? (
          <>
            <Button size="sm" variant="outline" disabled={mutation.isPending} onClick={() => { setOpen(false); mutation.reset(); }}>Quay lại</Button>
            <Button size="sm" variant="destructive" loading={mutation.isPending} disabled={reason.trim().length < 5} onClick={() => void release(taxCode)}>Xác nhận thu hồi mã</Button>
          </>
        ) : (
          <Button size="sm" variant="outline" className="text-destructive" onClick={() => setOpen(true)}>Thu hồi mã số thuế</Button>
        )}
      </div>
    </section>
  );
}
