"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useContractTypeCriteria, useReviewScope } from "@/hooks/contracts/use-criteria";
import { basisKindLabels, formatAmount } from "@/lib/review/criteria-display";
import type { CriteriaScope, CriterionDefinition, CriterionThreshold } from "@/types/criteria";

export type CriteriaScopeSource =
  | { kind: "contract"; contractId: string }
  | { kind: "type"; contractType: string; party?: string; industry?: string; withoutPolicy?: boolean };

function thresholdText(threshold: CriterionThreshold) {
  const prefix = threshold.kind === "at_least" ? "tối thiểu" : "tối đa";
  const parts = [];
  if (threshold.limit !== undefined) parts.push(`${threshold.field} ${prefix} ${formatAmount(threshold.limit, threshold.unit)}`);
  for (const tier of threshold.tiers ?? []) parts.push(`${prefix} ${formatAmount(tier.limit, threshold.unit)} khi ${tier.when}`);
  return parts.join("; ");
}

function CriterionItem({ item }: { item: CriterionDefinition }) {
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-[#e4e8ef] bg-white px-4 py-3">
      <p className="m-0 flex flex-wrap items-center gap-2 text-ui font-semibold leading-6">
        <code className="font-mono text-ui-meta font-semibold text-slate-500">{item.code}</code>
        <span className="[overflow-wrap:anywhere]">{item.title}</span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Badge variant="outline">Không đạt: {item.failedLabel}</Badge>
        <Badge variant="neutral">{basisKindLabels[item.basis.kind] ?? item.basis.label}</Badge>
        {item.industry && <Badge variant="info">Ngành {item.industry.name}</Badge>}
        {item.applies === "other_party" && <Badge variant="warning">Dành cho bên còn lại</Badge>}
      </div>
      {item.question && <p className="m-0 text-ui-meta leading-5 text-slate-700">{item.question}</p>}
      <p className="m-0 text-ui-meta leading-5 text-muted-foreground">{item.whyItMatters}</p>
      {item.threshold && <p className="m-0 text-ui-meta leading-5 text-slate-700">Ngưỡng: {thresholdText(item.threshold)}</p>}
      {item.basis.legalRefs.length > 0 && (
        <p className="m-0 text-ui-meta leading-5 text-slate-600">Căn cứ: {item.basis.legalRefs.join("; ")}</p>
      )}
      {item.conditions.length > 0 && (
        <p className="m-0 text-ui-meta leading-5 text-slate-600">Chỉ kiểm tra khi: {item.conditions.join("; ")}</p>
      )}
      {item.notes.map((note) => (
        <p key={note} className="m-0 text-ui-meta leading-5 text-amber-800">{note}</p>
      ))}
    </li>
  );
}

function ScopeBody({ data, withoutPolicy }: { data: CriteriaScope; withoutPolicy?: boolean }) {
  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-ui-meta leading-5 text-muted-foreground">
        {[
          data.contractType.name,
          data.party ? `bạn là ${data.party.name}` : "chưa chọn bên",
          data.industry ? `ngành ${data.industry.name}` : "không có tiêu chí ngành",
          `bộ tiêu chí phiên bản ${data.criteriaSetVersion}`,
        ].join(" · ")}
      </p>
      <dl className="m-0 grid grid-cols-3 gap-3">
        {[
          { label: "Luôn kiểm tra", value: data.summary.applicable },
          { label: "Kiểm tra khi có điều kiện", value: data.summary.conditional },
          { label: "Dành cho bên còn lại", value: data.summary.otherParty },
        ].map((entry) => (
          <div key={entry.label} className="rounded-lg border border-[#e4e8ef] px-3 py-2">
            <dt className="text-ui-caption text-muted-foreground">{entry.label}</dt>
            <dd className="m-0 text-ui-card font-bold tabular-nums">{entry.value}</dd>
          </div>
        ))}
      </dl>
      {withoutPolicy && (
        <p className="m-0 rounded-lg border border-[#f0d5c0] bg-[#fff9f1] p-3 text-ui-meta leading-5 text-[#80572a]">
          Danh sách này chưa gồm tiêu chí trong chính sách của công ty. Chúng được thêm khi bạn xác nhận hợp đồng.
        </p>
      )}
      {data.topics.map((topic) => (
        <section key={topic.topic} className="overflow-hidden rounded-xl border border-[#e4e8ef]">
          <div className="bg-[#fbfcfe] px-4 py-2.5">
            <h3 className="m-0 flex items-center justify-between gap-3 text-ui font-semibold">
              {topic.topic}
              <span className="text-ui-caption font-medium text-muted-foreground tabular-nums">{topic.criteria.length}</span>
            </h3>
            {topic.scope === "when_clause_present" && topic.clauseTypes.length > 0 && (
              <p className="m-0 mt-0.5 text-ui-caption text-muted-foreground">
                Chỉ kiểm tra khi hợp đồng có điều khoản {topic.clauseTypes.map((type) => type.name.toLocaleLowerCase("vi")).join(", ")}.
              </p>
            )}
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 border-t border-[#eef1f5] bg-[#fbfcfe] p-3">
            {topic.criteria.map((item) => <CriterionItem key={item.code} item={item} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function CriteriaScopeDialog({ source, onClose }: { source: CriteriaScopeSource; onClose: () => void }) {
  const scope = useReviewScope(source.kind === "contract" ? source.contractId : "", source.kind === "contract");
  const typed = useContractTypeCriteria(
    source.kind === "type" ? source.contractType : undefined,
    source.kind === "type" ? { party: source.party, industry: source.industry } : {},
    source.kind === "type",
  );
  const query = source.kind === "contract" ? scope : typed;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[min(820px,calc(100dvh-2rem))] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle>Các tiêu chí sẽ kiểm tra</DialogTitle>
          <DialogDescription>Mỗi tiêu chí có câu hỏi, lý do quan trọng và căn cứ. Kết quả của từng tiêu chí hiện trong bảng tiêu chí sau khi rà soát.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          {query.isPending ? (
            <div role="status" aria-label="Đang tải tiêu chí" className="h-64 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" />
          ) : query.isError ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-ui text-red-900">
              {query.error.message}
              <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Thử lại</Button>
            </div>
          ) : (
            <ScopeBody data={query.data} withoutPolicy={source.kind === "type" && source.withoutPolicy} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
