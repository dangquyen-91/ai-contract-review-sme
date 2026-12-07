"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Ban, FileSearch, MessageSquare, Package, PenLine, Pencil, Plus, RefreshCw, RotateCcw, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialogProvider, useConfirm } from "@/components/ui/confirm-dialog";
import { CreatePlanDialog } from "@/components/management/create-plan-dialog";
import { BusinessTrialSection } from "@/components/management/business-trial-section";
import { Limit, SectionTitle } from "@/components/management/plan-catalog-parts";
import { usePlanCatalog, usePlanCatalogActions } from "@/hooks/subscription/use-plan-catalog";
import { formatMoney, formatPlanNumber } from "@/lib/subscription/subscription-plans";
import type { CatalogPlan, CatalogTopUpPack } from "@/types/plan-catalog";
import styles from "@/styles/user_management/user-management.module.css";

const audienceLabel = { personal: "Cá nhân", business: "Doanh nghiệp" } as const;
const kindLabel = { analysis: "Rà soát", chat: "Chat", drafting: "Soạn AI" } as const;
const MIN_PAID_PRICE = 2000;

type Field = { key: string; label: string; hint?: string; min: number; text?: boolean; toggle?: boolean };
type Editing =
  | { type: "plan"; item: CatalogPlan }
  | { type: "pack"; item: CatalogTopUpPack };

function planFields(plan: CatalogPlan): Field[] {
  const personal = plan.audience === "personal";
  return [
    { key: "name", label: "Tên gói", min: 0, text: true },
    {
      key: "price", label: "Giá mỗi tháng (đồng)", min: plan.code === "personal_free" ? 0 : MIN_PAID_PRICE,
      hint: plan.code === "personal_free" ? "Gói miễn phí luôn giữ giá 0 đồng." : "Mỗi gói cùng loại tài khoản có giá khác nhau; giá quyết định nâng hay hạ gói.",
    },
    { key: "analysisLimit", label: "Lượt rà soát mỗi tháng", min: 0 },
    { key: "draftingLimit", label: "Lượt soạn AI mỗi tháng", min: personal ? 1 : 0 },
    { key: "chatLimit", label: "Lượt chat mỗi tháng", min: 0 },
    { key: "memberLimit", label: "Số thành viên tối đa", min: 1, hint: personal ? "Gói cá nhân chỉ có 1 thành viên." : undefined },
    {
      key: "expertSupport", label: "Có chuyên gia pháp lý xác minh kết quả rà soát", min: 0, toggle: true,
      hint: "Tài khoản dùng gói này được gửi kết quả rà soát cho chuyên gia. Kỳ đã thanh toán giữ quyền lợi lúc mua.",
    },
  ];
}
const packFields: Field[] = [
  { key: "name", label: "Tên gói", min: 0, text: true },
  { key: "units", label: "Số lượt được cộng", min: 1 },
  { key: "price", label: "Giá (đồng)", min: MIN_PAID_PRICE },
];

// Personal before business, then cheapest first, so the tiers read in upgrade order.
const audienceOrder = { personal: 0, business: 1 } as const;
const kindOrder = { analysis: 0, drafting: 1, chat: 2 } as const;
const byTier = <T extends { audience: keyof typeof audienceOrder; price: number }>(a: T, b: T) =>
  audienceOrder[a.audience] - audienceOrder[b.audience] || a.price - b.price;
const byPack = (a: CatalogTopUpPack, b: CatalogTopUpPack) =>
  audienceOrder[a.audience] - audienceOrder[b.audience] || kindOrder[a.kind] - kindOrder[b.kind] || a.price - b.price;

function AudienceBadge({ audience }: { audience: keyof typeof audienceLabel }) {
  const tone = audience === "business" ? "bg-indigo-50 text-indigo-700 ring-indigo-200" : "bg-slate-50 text-slate-600 ring-slate-200";
  return <span className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${tone}`}>{audienceLabel[audience]}</span>;
}

const kindIcon: Record<keyof typeof kindLabel, LucideIcon> = { analysis: FileSearch, drafting: PenLine, chat: MessageSquare };

function OffSaleBadge() {
  return (
    <span className="inline-flex whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-300">
      Ngừng bán
    </span>
  );
}

/** Takes a plan off sale or puts it back, after the Manager confirms. */
function PlanStatusButton({ plan }: { plan: CatalogPlan }) {
  const confirm = useConfirm();
  const { setPlanStatus } = usePlanCatalogActions();
  const onSale = plan.isActive !== false;
  // The free personal plan is what every personal account falls back to.
  if (plan.code === "personal_free") return null;

  const toggle = async () => {
    const accepted = await confirm(
      onSale
        ? {
          title: `Ngừng bán ${plan.name}?`,
          description: "Gói bị ẩn khỏi trang giá và không thể mua, gia hạn hay chọn để hạ gói. Tài khoản đang dùng giữ gói đến hết kỳ đã thanh toán.",
          confirmLabel: "Ngừng bán",
          destructive: true,
        }
        : {
          title: `Mở bán lại ${plan.name}?`,
          description: "Gói hiện lại trên trang giá với giá và hạn mức hiện tại.",
          confirmLabel: "Mở bán lại",
        },
    );
    if (!accepted) return;
    try {
      await setPlanStatus.mutateAsync({ plan, isActive: !onSale });
      toast.success(onSale ? `Đã ngừng bán ${plan.name}.` : `Đã mở bán lại ${plan.name}.`);
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "Không thể đổi trạng thái gói. Vui lòng thử lại.");
    }
  };

  return (
    <Button variant="ghost" size="sm" className="w-full" disabled={setPlanStatus.isPending} onClick={() => void toggle()}>
      {onSale ? <Ban aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
      {onSale ? "Ngừng bán" : "Mở bán lại"}
    </Button>
  );
}

function PlanCard({ plan, onEdit }: { plan: CatalogPlan; onEdit: () => void }) {
  const offSale = plan.isActive === false;
  return (
    <article
      className={`flex flex-col rounded-2xl border border-[#e1e7f0] bg-white p-5 shadow-[0_3px_14px_-9px_#23416b20] transition-colors hover:border-[#c9d6ea] ${offSale ? "opacity-75" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <AudienceBadge audience={plan.audience} />
            {offSale && <OffSaleBadge />}
          </div>
          <h4 className="mt-2 truncate text-base font-semibold text-slate-900">{plan.name}</h4>
          <p className="truncate text-xs text-slate-400">{plan.code}</p>
        </div>
        <LockNote count={plan.openOrders} />
      </div>
      <p className="mt-3 flex items-baseline gap-1">
        <span className="text-2xl font-semibold tracking-[-0.5px] tabular-nums text-slate-900">{plan.price ? formatMoney(plan.price) : "Miễn phí"}</span>
        {plan.price > 0 && <span className="text-xs text-slate-500">/ tháng</span>}
      </p>
      <ul className="mt-4 divide-y divide-[#eef2f7] border-y border-[#eef2f7] text-sm">
        <Limit icon={FileSearch} label="Rà soát" value={formatPlanNumber(plan.analysisLimit)} />
        <Limit icon={PenLine} label="Soạn AI" value={formatPlanNumber(plan.draftingLimit)} />
        <Limit icon={MessageSquare} label="Chat" value={formatPlanNumber(plan.chatLimit)} />
        <Limit icon={Users} label="Thành viên" value={formatPlanNumber(plan.memberLimit)} />
        <Limit
          icon={ShieldCheck}
          label="Chuyên gia"
          value={plan.expertSupport ? <span className="text-emerald-700">Có</span> : <span className="font-normal text-slate-400">Không</span>}
        />
      </ul>
      <div className="mt-4 grid gap-1.5">
        <Button variant="outline" size="sm" className="w-full" onClick={onEdit}>
          <Pencil aria-hidden="true" />Sửa gói
        </Button>
        <PlanStatusButton plan={plan} />
      </div>
    </article>
  );
}

function PackGroup({ audience, packs, onEdit }: { audience: keyof typeof audienceLabel; packs: CatalogTopUpPack[]; onEdit: (pack: CatalogTopUpPack) => void }) {
  return (
    <section aria-label={`Gói mua thêm cho tài khoản ${audienceLabel[audience].toLowerCase()}`} className="overflow-hidden rounded-2xl border border-[#e1e7f0] bg-white shadow-[0_3px_14px_-9px_#23416b20]">
      <header className="flex items-center justify-between border-b border-[#eef2f7] bg-[#fafbfd] px-5 py-3">
        <AudienceBadge audience={audience} />
        <span className="text-xs text-slate-500">{packs.length} gói</span>
      </header>
      <ul className="divide-y divide-[#eef2f7]">
        {packs.map((pack) => {
          const Icon = kindIcon[pack.kind];
          return (
            <li key={pack.code} className="flex items-center gap-3 px-5 py-3.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#f0f5ff] text-[#2864dc]"><Icon className="size-4" aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{pack.name}</p>
                <p className="text-xs text-slate-500">{formatPlanNumber(pack.units)} lượt {kindLabel[pack.kind].toLowerCase()}</p>
              </div>
              <LockNote count={pack.openOrders} hideEmpty />
              <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900">{formatMoney(pack.price)}</span>
              <Button variant="ghost" size="icon-sm" aria-label={`Sửa ${pack.name}`} title="Sửa" onClick={() => onEdit(pack)}>
                <Pencil aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function LockNote({ count, hideEmpty = false }: { count: number; hideEmpty?: boolean }) {
  if (!count) return hideEmpty ? null : <span className="text-xs text-slate-400">Không có đơn chờ</span>;
  return <span className="inline-flex whitespace-nowrap rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">{count} đơn chờ</span>;
}

function EditDialog({ editing, onClose }: { editing: Editing | null; onClose: () => void }) {
  const { updatePlan, updateTopUpPack } = usePlanCatalogActions();
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const item = editing?.item;
  const fields = editing ? (editing.type === "plan" ? planFields(editing.item) : packFields) : [];
  const original = (key: string) => String((item as Record<string, unknown> | undefined)?.[key] ?? "");
  const value = (key: string) => values[key] ?? original(key);
  const saving = updatePlan.isPending || updateTopUpPack.isPending;
  const locked = (item?.openOrders ?? 0) > 0;

  const close = () => {
    setValues({});
    setError("");
    onClose();
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const changes: Record<string, string | number | boolean> = {};
    for (const field of fields) {
      const next = value(field.key).trim();
      if (next === original(field.key)) continue;
      changes[field.key] = field.toggle ? next === "true" : field.text ? next : Number(next);
    }
    if (!Object.keys(changes).length) return close();
    setError("");
    try {
      if (editing.type === "plan") await updatePlan.mutateAsync({ plan: editing.item, changes });
      else await updateTopUpPack.mutateAsync({ pack: editing.item, changes });
      toast.success(`Đã cập nhật ${editing.item.name}.`);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không thể lưu thay đổi. Vui lòng thử lại.");
    }
  };

  return (
    <Dialog open={editing !== null} onOpenChange={(open) => { if (!open && !saving) close(); }}>
      <DialogContent>
        <DialogTitle>Sửa {item?.name}</DialogTitle>
        <DialogDescription>
          Thay đổi áp dụng cho lần mua, gia hạn hoặc nâng cấp tiếp theo. Kỳ đã thanh toán giữ nguyên giá và hạn mức đã mua.
        </DialogDescription>
        {locked && (
          <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
            Đang có {item?.openOrders} đơn thanh toán chưa hoàn tất cho gói này. Bạn có thể sửa khi các đơn đã được thanh toán hoặc hết hạn (tối đa 15 phút).
          </p>
        )}
        <form className="grid gap-4" onSubmit={submit}>
          {fields.map((field) => field.toggle ? (
            <label key={field.key} className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-[#2864dc]"
                disabled={saving || locked}
                checked={value(field.key) === "true"}
                onChange={(event) => setValues((current) => ({ ...current, [field.key]: String(event.target.checked) }))}
              />
              <span className="font-medium">{field.label}</span>
              {field.hint && <span className="col-start-2 text-xs text-slate-500">{field.hint}</span>}
            </label>
          ) : (
            <label key={field.key} className="grid gap-1.5 text-sm">
              <span className="font-medium">{field.label}</span>
              <Input
                type={field.text ? "text" : "number"}
                inputMode={field.text ? undefined : "numeric"}
                min={field.text ? undefined : field.min}
                step={field.text ? undefined : 1}
                minLength={field.text ? 2 : undefined}
                maxLength={field.text ? 60 : undefined}
                required
                disabled={saving || locked}
                value={value(field.key)}
                onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
              />
              {field.hint && <span className="text-xs text-slate-500">{field.hint}</span>}
            </label>
          ))}
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close} disabled={saving}>Hủy</Button>
            <Button type="submit" disabled={saving || locked}>{saving ? "Đang lưu…" : "Lưu thay đổi"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PlanCatalogManagement() {
  return (
    <ConfirmDialogProvider>
      <PlanCatalogWorkspace />
    </ConfirmDialogProvider>
  );
}

function PlanCatalogWorkspace() {
  const catalog = usePlanCatalog();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [creating, setCreating] = useState(false);
  const edit = (next: Editing) => setEditing(next);

  return (
    <section className={styles.workspace} aria-label="Quản lý gói dịch vụ">
      <header className={styles.heading}>
        <div className={styles.headingCopy}>
          <span className={styles.headingIcon}><Package size={20} aria-hidden="true" /></span>
          <div>
            <h2>Gói dịch vụ và gói mua thêm lượt</h2>
            <p>Giá và hạn mức hiển thị cho khách hàng khi mua, gia hạn hoặc nâng cấp. Mọi thay đổi được ghi vào nhật ký quản trị.</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" />Thêm gói
          </Button>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Tải lại"
            title="Tải lại"
            disabled={catalog.isFetching}
            onClick={() => void catalog.refetch()}
          >
            <RefreshCw className={catalog.isFetching ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden="true" />
          </Button>
        </div>
      </header>
      {catalog.isPending ? (
        <p role="status" className="px-6 py-12 text-center text-sm text-slate-500">Đang tải danh sách gói…</p>
      ) : catalog.isError ? (
        <div role="alert" className="grid justify-items-center gap-3 px-6 py-12 text-center text-sm">
          <p>{catalog.error.message}</p>
          <Button variant="outline" size="sm" onClick={() => void catalog.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <div className="grid gap-8" aria-busy={catalog.isFetching}>
          <section aria-label="Gói dịch vụ theo tháng">
            <SectionTitle
              title="Gói dịch vụ theo tháng"
              description="Hạn mức được cấp lại mỗi kỳ tháng. Kỳ đã thanh toán giữ nguyên quyền lợi lúc mua. Gói ngừng bán bị ẩn khỏi trang giá."
            />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[...catalog.data.plans].sort(byTier).map((plan) => (
                <PlanCard key={plan.code} plan={plan} onEdit={() => edit({ type: "plan", item: plan })} />
              ))}
            </div>
          </section>
          {catalog.data.trial && <BusinessTrialSection trial={catalog.data.trial} />}
          <section aria-label="Gói mua thêm lượt">
            <SectionTitle title="Gói mua thêm lượt" description="Chỉ gói trả phí được mua thêm; lượt cộng vào kỳ hiện tại." />
            <div className="grid gap-4 lg:grid-cols-2">
              {(["personal", "business"] as const).map((audience) => (
                <PackGroup
                  key={audience}
                  audience={audience}
                  packs={[...catalog.data.topUpPacks].filter((pack) => pack.audience === audience).sort(byPack)}
                  onEdit={(pack) => edit({ type: "pack", item: pack })}
                />
              ))}
            </div>
          </section>
        </div>
      )}
      <EditDialog key={editing ? `${editing.type}:${editing.item.code}` : "closed"} editing={editing} onClose={() => setEditing(null)} />
      <CreatePlanDialog open={creating} plans={catalog.data?.plans ?? []} onClose={() => setCreating(false)} />
    </section>
  );
}
