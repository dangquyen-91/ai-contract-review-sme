"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { IndustryOption } from "@/hooks/organizations/use-industry-options";
import { industryLabel, industryValue } from "@/lib/organizations/industry";
import { IndustryInput } from "./industry-input";
import { useUpdateOrganizationIndustry } from "@/hooks/organizations/use-organizations";

export function OrganizationIndustryDialog({ organizationId, industry, options, onClose }: {
  organizationId: string;
  industry: string | null;
  options: IndustryOption[];
  onClose: () => void;
}) {
  const id = useId();
  const current = industryLabel(industry, options);
  const [value, setValue] = useState(current);
  const next = industryValue(value, options);
  const mutation = useUpdateOrganizationIndustry(organizationId);

  async function save() {
    try {
      if (next.length < 2) return;
      await mutation.mutateAsync(next);
      toast.success("Đã cập nhật ngành kinh doanh.");
      onClose();
    } catch {
      return;
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}><DialogContent busy={mutation.isPending}>
    <DialogHeader>
      <DialogTitle>Ngành kinh doanh</DialogTitle>
      <DialogDescription>AI dùng ngành của tổ chức để kiểm tra thêm các điểm riêng của lĩnh vực trong mọi hợp đồng được rà soát.</DialogDescription>
    </DialogHeader>
    <label htmlFor={`${id}-industry`} className="grid gap-2 text-sm">Ngành
      <IndustryInput id={`${id}-industry`} value={value} onChange={(event) => setValue(event.target.value)} disabled={mutation.isPending}
        className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60" />
    </label>
    {mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
    <DialogFooter className="gap-2">
      <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>Đóng</Button>
      <Button type="button" loading={mutation.isPending} disabled={next.length < 2 || next === (industry ?? "")} onClick={save}>Lưu</Button>
    </DialogFooter>
  </DialogContent></Dialog>;
}
