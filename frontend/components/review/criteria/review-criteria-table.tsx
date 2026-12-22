"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useReviewCriteria } from "@/hooks/contracts/use-criteria";
import { useIndustryOptions } from "@/hooks/organizations/use-industry-options";
import { basisKindLabels, limitText, observedText, outcomeFilters, outcomeVariant } from "@/lib/review/criteria-display";
import type { CriterionOutcome, ReviewCriteria, ReviewCriterion } from "@/types/criteria";

const summaryItems: { key: keyof ReviewCriteria["summary"]; label: string; text: string }[] = [
  { key: "passed", label: "Đạt", text: "text-emerald-700" },
  { key: "failed", label: "Không đạt", text: "text-rose-700" },
  { key: "unverified", label: "Chưa xác minh được", text: "text-amber-700" },
  { key: "notChecked", label: "Không kiểm tra được", text: "text-amber-700" },
  { key: "notApplicable", label: "Không áp dụng", text: "text-slate-600" },
];

function CriterionRow({ item, industryName }: { item: ReviewCriterion; industryName?: string }) {
  const observed = observedText(item);
  const limit = limitText(item);
  return (
    <li className="grid gap-2 border-t border-[#eef1f5] px-4 py-3 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4">
      <div className="min-w-0 space-y-1.5">
        <p className="m-0 flex flex-wrap items-center gap-2 text-ui font-semibold leading-6 text-card-foreground">
          <code className="font-mono text-ui-meta font-semibold text-slate-500">{item.code}</code>
          <span className="[overflow-wrap:anywhere]">{item.title}</span>
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline">{basisKindLabels[item.basisKind] ?? item.basisKind}</Badge>
          {industryName && <Badge variant="info">Ngành {industryName}</Badge>}
          {item.clauseTitle && <Badge variant="neutral">{item.clauseTitle}</Badge>}
          {item.occurrences && item.occurrences > 1 ? <Badge variant="neutral">{item.occurrences} chỗ</Badge> : null}
        </div>
        {(observed || limit) && (
          <p className="m-0 text-ui-meta leading-5 text-slate-600">
            {observed && <>Hợp đồng ghi: <strong className="font-semibold text-slate-800">{observed}</strong></>}
            {observed && limit && " · "}
            {limit && <>Ngưỡng: <strong className="font-semibold text-slate-800">{limit}</strong></>}
          </p>
        )}
        {item.reason && <p className="m-0 text-ui-meta leading-5 text-muted-foreground [overflow-wrap:anywhere]">{item.reason}</p>}
      </div>
      <div className="sm:text-right">
        <Badge variant={outcomeVariant[item.outcome]}>{item.label}</Badge>
      </div>
    </li>
  );
}

export function ReviewCriteriaTable({ reviewId }: { reviewId?: string | null }) {
  const query = useReviewCriteria(reviewId);
  const industries = useIndustryOptions();
  const [filter, setFilter] = useState<CriterionOutcome | "all">("all");

  if (!reviewId) {
    return <p className="m-0 p-6 text-ui text-muted-foreground">Phiên bản hiện tại chưa có lượt rà soát hoàn tất.</p>;
  }
  if (query.isPending) {
    return <div role="status" aria-label="Đang tải bảng tiêu chí" className="m-5 h-64 animate-pulse rounded-xl bg-slate-100 motion-reduce:animate-none" />;
  }
  if (query.isError) {
    return (
      <div role="alert" className="m-5 flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-ui text-red-900">
        {query.error.message}
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Thử lại</Button>
      </div>
    );
  }
  const data = query.data;
  if (!data.available) {
    return (
      <p className="m-5 rounded-xl border border-border bg-slate-50 p-4 text-ui leading-6 text-slate-700">
        Lượt rà soát này được thực hiện trước khi hệ thống lưu bảng tiêu chí. Hãy rà soát lại để xem kết quả của từng tiêu chí.
      </p>
    );
  }
  const nameOf = (code?: string) => (code ? industries.find((option) => option.code === code)?.name ?? code : undefined);
  const topics = data.topics
    .map((topic) => ({ ...topic, criteria: topic.criteria.filter((item) => filter === "all" || item.outcome === filter) }))
    .filter((topic) => topic.criteria.length);

  return (
    <div className="grid gap-5 bg-card p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="m-0 text-ui-card font-semibold">Bảng tiêu chí</h2>
        <p className="m-0 text-ui-meta leading-5 text-muted-foreground">
          Kết quả của {data.summary.total} tiêu chí AI đã kiểm tra trong lượt rà soát này, gồm tiêu chí chung, tiêu chí của ngành và chính sách công ty.
        </p>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {summaryItems.map((entry) => (
          <div key={entry.key} className="rounded-lg border border-[#e4e8ef] px-3 py-2">
            <dt className="text-ui-caption text-muted-foreground">{entry.label}</dt>
            <dd className={`m-0 text-ui-card font-bold tabular-nums ${entry.text}`}>{data.summary[entry.key]}</dd>
          </div>
        ))}
      </dl>
      <div role="radiogroup" aria-label="Lọc theo kết quả" className="flex flex-wrap gap-2">
        {outcomeFilters.map((option) => (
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
      {topics.length ? (
        topics.map((topic) => (
          <section key={topic.topic} className="overflow-hidden rounded-xl border border-[#e4e8ef]">
            <h3 className="m-0 flex items-center justify-between gap-3 bg-[#fbfcfe] px-4 py-2.5 text-ui font-semibold">
              {topic.topic}
              <span className="text-ui-caption font-medium text-muted-foreground tabular-nums">{topic.criteria.length}</span>
            </h3>
            <ul className="m-0 list-none p-0">
              {topic.criteria.map((item, index) => (
                <CriterionRow key={`${item.source}:${item.code}:${index}`} item={item} industryName={nameOf(item.industry)} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="m-0 py-6 text-center text-ui text-muted-foreground">Không có tiêu chí nào với kết quả này.</p>
      )}
    </div>
  );
}
