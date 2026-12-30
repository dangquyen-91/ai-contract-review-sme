"use client";

import { useId, useState } from "react";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { useVersionComparison } from "@/hooks/contracts/use-criteria";
import { useIndustryOptions } from "@/hooks/organizations/use-industry-options";
import { limitText, observedText } from "@/lib/review/criteria-display";
import type { ContractVersionSummary } from "@/types/contracts";
import type { CompareItem, CompareSide, CompareStatus, VersionComparison } from "@/types/version-compare";

const statusVariant: Record<CompareStatus, "success" | "danger" | "warning" | "neutral"> = {
  resolved: "success",
  remaining: "danger",
  new: "danger",
  no_longer_checkable: "warning",
  not_comparable: "neutral",
  unchanged: "neutral",
};

const outcomeTone: Record<CompareSide["outcome"], string> = {
  passed: "text-emerald-700",
  failed: "text-rose-700",
  not_applicable: "text-slate-500",
  not_checked: "text-amber-700",
  unverified: "text-amber-700",
};

type Filter = CompareStatus | "changes" | "all";

const filters: { value: Filter; label: string }[] = [
  { value: "changes", label: "Có thay đổi hoặc còn tồn tại" },
  { value: "resolved", label: "Đã khắc phục" },
  { value: "remaining", label: "Còn tồn tại" },
  { value: "new", label: "Phát sinh mới" },
  { value: "no_longer_checkable", label: "Không còn kiểm tra được" },
  { value: "not_comparable", label: "Không so sánh được" },
  { value: "all", label: "Tất cả" },
];

function SideCell({ label, side }: { label: string; side: CompareSide | null }) {
  if (!side) return <div className="min-w-0 text-ui-meta text-muted-foreground"><span className="font-medium">{label}:</span> không được đánh giá</div>;
  const observed = observedText({ observed: side.observed ?? undefined, unit: side.unit ?? undefined });
  const limit = limitText({ limit: side.limit ?? undefined, limitKind: side.limitKind ?? undefined, unit: side.unit ?? undefined });
  return (
    <div className="min-w-0 space-y-0.5 text-ui-meta leading-5">
      <p className="m-0"><span className="font-medium text-muted-foreground">{label}:</span> <strong className={`font-semibold ${outcomeTone[side.outcome]}`}>{side.label}</strong></p>
      {(observed || limit) && <p className="m-0 text-slate-600">{observed && `Hợp đồng ghi ${observed}`}{observed && limit && " · "}{limit && `ngưỡng ${limit}`}</p>}
      {side.clauseTitle && <p className="m-0 text-slate-500 [overflow-wrap:anywhere]">{side.clauseTitle}</p>}
    </div>
  );
}

function CompareRow({ item, data }: { item: CompareItem; data: VersionComparison }) {
  return (
    <li className="space-y-2 border-t border-[#eef1f5] px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="m-0 flex min-w-0 flex-wrap items-center gap-2 text-ui font-semibold leading-6">
          <code className="font-mono text-ui-meta font-semibold text-slate-500">{item.code}</code>
          <span className="[overflow-wrap:anywhere]">{item.title}</span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={statusVariant[item.status]}>{item.statusLabel}</Badge>
          {item.improvedLabel && <Badge variant="info">{item.improvedLabel}</Badge>}
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-start">
        <SideCell label={`Phiên bản ${data.from.versionNumber}`} side={item.from} />
        <ArrowRight aria-hidden="true" className="hidden size-4 text-slate-400 sm:mt-0.5 sm:block" />
        <SideCell label={`Phiên bản ${data.to.versionNumber}`} side={item.to} />
      </div>
      {item.unstableLabel && (
        <p className="m-0 flex items-start gap-1.5 rounded-md bg-amber-50 px-2.5 py-1.5 text-ui-meta leading-5 text-amber-900">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          {item.unstableLabel}. Kết quả đổi có thể do AI đánh giá khác giữa hai lượt, không phải do hợp đồng được sửa.
        </p>
      )}
      {item.onlyInLabel && <p className="m-0 text-ui-meta leading-5 text-muted-foreground">{item.onlyInLabel}.</p>}
      {item.to?.reason && item.status !== "resolved" && item.status !== "unchanged" && (
        <p className="m-0 text-ui-meta leading-5 text-muted-foreground [overflow-wrap:anywhere]">{item.to.reason}</p>
      )}
    </li>
  );
}

function BasisNotice({ data }: { data: VersionComparison }) {
  const industries = useIndustryOptions();
  const name = (code: string | null) => (code ? industries.find((item) => item.code === code)?.name ?? code : "không có ngành");
  const changes = [
    data.basisChanges.criteriaSet && `bộ tiêu chí chung (${data.from.criteriaSetVersion ?? "?"} sang ${data.to.criteriaSetVersion ?? "?"})`,
    data.basisChanges.policy && `chính sách công ty (bản ${data.from.policyRevision ?? 0} sang bản ${data.to.policyRevision ?? 0})`,
    data.basisChanges.industry && `ngành (${name(data.from.industry)} sang ${name(data.to.industry)})`,
  ].filter(Boolean);
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-[#f0d5c0] bg-[#fff9f1] p-3 text-ui-meta leading-5 text-[#80572a]">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p className="m-0">
        Hai lượt rà soát không dùng cùng chuẩn: khác {changes.join(", ")}. Tiêu chí chỉ có ở một lượt được xếp vào “Không so sánh được”, không tính là đã khắc phục.
      </p>
    </div>
  );
}

function ComparisonResult({ data }: { data: VersionComparison }) {
  const [filter, setFilter] = useState<Filter>("changes");
  const items = data.items.filter((item) =>
    filter === "all" ? true : filter === "changes" ? item.status !== "unchanged" : item.status === filter,
  );
  const stats = [
    { label: "Đã khắc phục", value: data.summary.resolved, tone: "text-emerald-700" },
    { label: "Còn tồn tại", value: data.summary.remaining, tone: "text-rose-700", note: data.summary.improved ? `${data.summary.improved} đã cải thiện` : undefined },
    { label: "Phát sinh mới", value: data.summary.new, tone: "text-rose-700" },
    { label: "Không còn kiểm tra được", value: data.summary.noLongerCheckable, tone: "text-amber-700" },
    { label: "Không so sánh được", value: data.summary.notComparable, tone: "text-slate-600" },
  ];
  return (
    <div className="space-y-4">
      {!data.sameBasis && <BasisNotice data={data} />}
      <dl className="m-0 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-lg border border-[#e4e8ef] px-3 py-2">
            <dt className="text-ui-caption text-muted-foreground">{stat.label}</dt>
            <dd className={`m-0 text-ui-card font-bold tabular-nums ${stat.tone}`}>{stat.value}</dd>
            {stat.note && <dd className="m-0 text-ui-caption text-muted-foreground">{stat.note}</dd>}
          </div>
        ))}
      </dl>
      {data.summary.unstable > 0 && (
        <p className="m-0 text-ui-meta leading-5 text-amber-800">
          {data.summary.unstable} tiêu chí đổi kết quả dù điều khoản liên quan không đổi. Nên rà soát lại hoặc kiểm tra thủ công trước khi coi là đã khắc phục.
        </p>
      )}
      <div role="radiogroup" aria-label="Lọc kết quả so sánh" className="flex flex-wrap gap-2">
        {filters.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={filter === option.value}
            onClick={() => setFilter(option.value)}
            className={`min-h-9 rounded-full border px-3 py-1.5 text-ui-meta transition-colors ${filter === option.value ? "border-primary bg-accent font-semibold text-primary" : "border-border bg-card text-card-foreground hover:border-primary"}`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {items.length ? (
        <ul className="m-0 list-none overflow-hidden rounded-xl border border-[#e4e8ef] p-0">
          {items.map((item) => <CompareRow key={`${item.source}:${item.code}`} item={item} data={data} />)}
        </ul>
      ) : (
        <p className="m-0 py-6 text-center text-ui text-muted-foreground">Không có tiêu chí nào trong nhóm này.</p>
      )}
    </div>
  );
}

export function VersionCompare({ contractId, versions }: { contractId: string; versions: ContractVersionSummary[] }) {
  const id = useId();
  const reviewed = versions
    .filter((version) => version.latestReview?.status === "completed")
    .sort((a, b) => b.versionNumber - a.versionNumber);
  const [toId, setToId] = useState(reviewed[0]?.id ?? "");
  const [fromId, setFromId] = useState(reviewed[1]?.id ?? "");
  const to = reviewed.find((version) => version.id === toId) ?? reviewed[0];
  const fromChoices = reviewed.filter((version) => to && version.versionNumber < to.versionNumber);
  const from = fromChoices.find((version) => version.id === fromId) ?? fromChoices[0];
  const query = useVersionComparison(contractId, from?.id, to?.id);

  if (reviewed.length < 2) {
    return (
      <p className="m-0 rounded-lg border border-dashed border-border p-4 text-ui leading-6 text-muted-foreground">
        Cần ít nhất hai phiên bản đã rà soát để so sánh kết quả tiêu chí. Sau mỗi vòng đàm phán, hãy tải phiên bản mới và rà soát lại.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-ui-meta font-medium" htmlFor={`${id}-from`}>
          Phiên bản trước
          <NativeSelect id={`${id}-from`} value={from?.id ?? ""} onChange={(event) => setFromId(event.target.value)}>
            {fromChoices.map((version) => <option key={version.id} value={version.id}>Phiên bản {version.versionNumber}</option>)}
          </NativeSelect>
        </label>
        <ArrowRight aria-hidden="true" className="mb-3 size-4 text-slate-400" />
        <label className="grid gap-1 text-ui-meta font-medium" htmlFor={`${id}-to`}>
          Phiên bản sau
          <NativeSelect id={`${id}-to`} value={to?.id ?? ""} onChange={(event) => { setToId(event.target.value); setFromId(""); }}>
            {reviewed.slice(0, -1).map((version) => <option key={version.id} value={version.id}>Phiên bản {version.versionNumber}</option>)}
          </NativeSelect>
        </label>
      </div>
      {query.isPending ? (
        <div role="status" aria-label="Đang so sánh" className="h-48 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" />
      ) : query.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-ui text-red-900">
          {query.error.message}
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <ComparisonResult data={query.data} />
      )}
    </div>
  );
}
