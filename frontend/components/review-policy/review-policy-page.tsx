"use client";

import { useState } from "react";
import { Building2, Clock, ListChecks, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialogProvider, useConfirm } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { useReviewPolicy, useReviewPolicyOptions, useSaveReviewPolicy } from "@/hooks/organizations/use-review-policy";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import { useOrganizationDashboard } from "@/providers/dashboard-provider";
import type { PolicyRule, PolicyRuleInput } from "@/types/review-policy";
import { PolicyRuleDialog } from "./policy-rule-dialog";
import { ReviewPolicyHistory } from "./review-policy-history";

const formatNumber = (value: number) => value.toLocaleString("vi-VN");

function toInput(rule: PolicyRule): PolicyRuleInput {
  return {
    code: rule.code,
    contractType: rule.contractType,
    ...(rule.party ? { party: rule.party } : {}),
    title: rule.title,
    ...(rule.reason ? { reason: rule.reason } : {}),
    ...(rule.baseCheck ? { baseCheck: rule.baseCheck } : {}),
    test: rule.test,
  };
}

function RuleCard({ rule, canEdit, busy, onEdit, onRemove }: {
  rule: PolicyRule;
  canEdit: boolean;
  busy: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const unit = rule.field?.unit ?? "";
  return (
    <li className="grid gap-2 border-t border-[#edf0f4] px-5 py-4 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4">
      <div className="min-w-0 space-y-1.5">
        <p className="m-0 flex flex-wrap items-center gap-2 text-ui font-semibold leading-6">
          <code className="font-mono text-ui-meta font-semibold text-slate-500">{rule.code}</code>
          <span className="[overflow-wrap:anywhere]">{rule.title}</span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="neutral">{rule.partyName ? `Khi công ty là ${rule.partyName}` : "Mọi bên"}</Badge>
          {rule.field && <Badge variant="outline">{rule.field.topic} · {rule.field.label}</Badge>}
          {rule.clauseTypeName && <Badge variant="outline">Điều khoản {rule.clauseTypeName}</Badge>}
          {rule.base && (
            <Badge variant="info">
              Siết từ {rule.base.code}: ngưỡng chung {rule.base.kind === "at_most" ? "tối đa" : "tối thiểu"} {formatNumber(rule.base.kind === "at_most" ? Math.max(...rule.base.limits) : Math.min(...rule.base.limits))}{unit}
            </Badge>
          )}
        </div>
        {rule.reason && <p className="m-0 text-ui-meta leading-5 text-muted-foreground [overflow-wrap:anywhere]">Lý do: {rule.reason}</p>}
        {rule.stale && <p role="alert" className="m-0 rounded-md bg-amber-50 px-2.5 py-1.5 text-ui-meta leading-5 text-amber-900">{rule.stale}</p>}
      </div>
      {canEdit && (
        <div className="flex items-start gap-1 sm:justify-end">
          <Button variant="ghost" size="sm" disabled={busy} onClick={onEdit}><Pencil aria-hidden="true" />Sửa</Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`Xoá ${rule.code}`} onClick={onRemove}><Trash2 aria-hidden="true" /></Button>
        </div>
      )}
    </li>
  );
}

function PolicyWorkspace({ orgId, canEdit }: { orgId: string; canEdit: boolean }) {
  const policy = useReviewPolicy(orgId);
  const options = useReviewPolicyOptions(orgId);
  const save = useSaveReviewPolicy(orgId);
  const confirm = useConfirm();
  const [selectedType, setSelectedType] = useState("");
  const [editing, setEditing] = useState<{ rule?: PolicyRule } | null>(null);

  if (policy.isPending || options.isPending) {
    return <div role="status" aria-label="Đang tải chính sách" className="h-80 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" />;
  }
  if (policy.isError || options.isError) {
    const error = policy.error ?? options.error;
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-5 text-ui text-red-900">
        {error?.message}
        <Button size="sm" variant="outline" onClick={() => { void policy.refetch(); void options.refetch(); }}>Thử lại</Button>
      </div>
    );
  }

  const data = policy.data;
  const meta = options.data;
  const types = meta.contractTypes;
  const current = types.find((item) => item.contractType.code === selectedType) ?? types[0];
  const rules = data.rules.filter((rule) => rule.contractType === current?.contractType.code);

  async function persist(next: PolicyRuleInput[], message: string) {
    try {
      await save.mutateAsync({ revision: data.revision, rules: next });
      toast.success(message);
      return true;
    } catch (error) {
      if (!editing) toast.error("Chưa lưu được chính sách", { description: error instanceof Error ? error.message : undefined });
      return false;
    }
  }

  async function saveRule(input: PolicyRuleInput) {
    const all = data.rules.map(toInput);
    const next = input.code ? all.map((rule) => (rule.code === input.code ? input : rule)) : [...all, input];
    if (await persist(next, input.code ? `Đã cập nhật ${input.code}.` : "Đã thêm tiêu chí công ty.")) setEditing(null);
  }

  async function removeRule(rule: PolicyRule) {
    const accepted = await confirm({
      title: `Xoá tiêu chí ${rule.code}?`,
      description: "Các lượt rà soát sau sẽ không chấm tiêu chí này nữa. Kết quả của các lượt đã rà soát vẫn được giữ.",
      confirmLabel: "Xoá",
      destructive: true,
    });
    if (accepted) await persist(data.rules.filter((item) => item.code !== rule.code).map(toInput), `Đã xoá ${rule.code}.`);
  }

  return (
    <div className="space-y-5">
      <StatGrid label="Tổng quan chính sách">
        <StatCard
          label="Ngành của tổ chức"
          value={<span className="text-lg sm:text-xl">{meta.industry?.name ?? "Chưa chọn ngành"}</span>}
          hint={meta.industry ? undefined : "Chưa chọn ngành trong danh mục"}
          icon={Building2}
          tone="blue"
        />
        <StatCard
          label="Số tiêu chí công ty"
          value={data.rules.length.toLocaleString("vi-VN")}
          hint={`Chấm thêm bên cạnh bộ tiêu chí chung ${meta.criteriaSetVersion}`}
          icon={ListChecks}
          tone="violet"
        />
        <StatCard
          label="Cập nhật lần cuối"
          value={<span className="text-lg sm:text-xl">{data.updatedAt ? formatVietnamDateTime(data.updatedAt) : "Chưa có"}</span>}
          hint={data.updatedAt ? "Áp dụng cho các lượt rà soát sau" : "Chưa lưu chính sách lần nào"}
          icon={Clock}
          tone="slate"
        />
      </StatGrid>
      {!canEdit && (
        <p className="m-0 rounded-lg border border-border bg-slate-50 p-3 text-ui-meta leading-5 text-slate-700">
          Chỉ chủ tổ chức thay đổi được chính sách. Bạn có thể xem để biết hợp đồng của công ty được chấm thêm những tiêu chí nào.
        </p>
      )}
      <div role="tablist" aria-label="Loại hợp đồng" className="flex flex-wrap gap-2">
        {types.map((item) => {
          const selected = item.contractType.code === current?.contractType.code;
          const count = data.rules.filter((rule) => rule.contractType === item.contractType.code).length;
          return (
            <button
              key={item.contractType.code}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSelectedType(item.contractType.code)}
              className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-1.5 text-ui-meta transition-colors ${selected ? "border-primary bg-accent font-semibold text-primary" : "border-border bg-card text-card-foreground hover:border-primary"}`}
            >
              {item.contractType.name}
              <span className="rounded-full bg-slate-100 px-1.5 text-ui-caption font-bold tabular-nums text-slate-600">{count}</span>
            </button>
          );
        })}
      </div>
      {current && (
        <section aria-labelledby="policy-type-heading" className="overflow-hidden rounded-xl border border-border bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 id="policy-type-heading" className="m-0 text-ui-card font-semibold">{current.contractType.name}</h2>
              <p className="mb-0 mt-1 text-ui-meta text-muted-foreground">Tiêu chí được chấm thêm, bên cạnh bộ tiêu chí chung phiên bản {meta.criteriaSetVersion}.</p>
            </div>
            {canEdit && (
              <Button size="sm" disabled={save.isPending} onClick={() => { save.reset(); setEditing({}); }}><Plus aria-hidden="true" />Thêm tiêu chí</Button>
            )}
          </header>
          {rules.length ? (
            <ul className="m-0 list-none p-0">
              {rules.map((rule) => (
                <RuleCard key={rule.code} rule={rule} canEdit={canEdit} busy={save.isPending}
                  onEdit={() => { save.reset(); setEditing({ rule }); }} onRemove={() => void removeRule(rule)} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="shield"
              title="Chưa có tiêu chí công ty"
              description="Hợp đồng loại này đang được chấm theo bộ tiêu chí chung."
            />
          )}
        </section>
      )}
      <ReviewPolicyHistory orgId={orgId} />
      {editing && current && (
        <PolicyRuleDialog
          options={meta}
          typeOptions={current}
          rule={editing.rule}
          busy={save.isPending}
          error={save.error?.message}
          onSave={(input) => void saveRule(input)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

export function ReviewPolicyPage() {
  const { data } = useOrganizationDashboard();
  if (!data || (data.role !== "owner" && data.role !== "staff")) return null;
  return (
    <ConfirmDialogProvider>
      <div className="space-y-6">
        <header className="space-y-2">
          <p className="m-0 text-xs font-semibold uppercase tracking-[0.12em] text-blue-700">Quản lý tổ chức</p>
          <h1 className="m-0 text-[clamp(22px,2.4vw,28px)] font-bold leading-tight tracking-[-0.02em]">Chính sách rà soát của công ty</h1>
          <p className="m-0 max-w-3xl text-ui leading-6 text-muted-foreground">
            Đặt chuẩn riêng của {data.organization.name}, ví dụ thời hạn thanh toán tối đa hay thời gian bảo hành tối thiểu. AI chấm các tiêu chí này cùng bộ tiêu chí chung, và kết quả hiện trong bảng tiêu chí dưới nhóm “Chính sách công ty”.
          </p>
        </header>
        <PolicyWorkspace orgId={data.organization.id} canEdit={data.role === "owner"} />
      </div>
    </ConfirmDialogProvider>
  );
}
