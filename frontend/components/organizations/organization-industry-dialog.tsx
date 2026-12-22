"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { IndustryOption } from "@/hooks/organizations/use-industry-options";
import { industryValue } from "@/lib/organizations/industry";
import { IndustryField } from "./industry-input";
import { useUpdateOrganizationIndustry } from "@/hooks/organizations/use-organizations";

export function OrganizationIndustryDialog({ organizationId, industry, options, onClose }: {
  organizationId: string;
  industry: string | null;
  options: IndustryOption[];
  onClose: () => void;
}) {
  const id = useId();
  const [value, setValue] = useState(industry ?? "");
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
      <DialogDescription>AI dùng ngành của tổ chức để kiểm tra thêm các tiêu chí riêng của lĩnh vực, trừ hợp đồng được chọn ngành riêng khi xác nhận thông tin.</DialogDescription>
    </DialogHeader>
    <div className="grid gap-2 text-sm"><label htmlFor={`${id}-industry`}>Ngành</label>
      <IndustryField id={`${id}-industry`} value={value} onChange={setValue} options={options} disabled={mutation.isPending}
        className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-card-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60" />
    </div>
    {mutation.error && <p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
    <DialogFooter className="gap-2">
      <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>Đóng</Button>
      <Button type="button" loading={mutation.isPending} disabled={next.length < 2 || next === (industry ?? "")} onClick={save}>Lưu</Button>
    </DialogFooter>
  </DialogContent></Dialog>;
}
