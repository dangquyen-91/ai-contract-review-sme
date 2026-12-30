"use client";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCriteriaSetLegalCheck } from "@/hooks/criteria-sets/use-criteria-set-releases";
import { criteriaSetsPath, criteriaSetUnitPath, refStatusLabels, verificationTriggerLabels } from "@/config/criteria-sets";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import { articleLabel } from "@/lib/criteria-sets/editor";
import type { CriteriaSetLegalCheck, CriteriaSetMeta } from "@/types/criteria-sets";

type Ref = CriteriaSetLegalCheck["checks"][number]["refs"][number];

function RefList({ refs, meta }: { refs: Ref[]; meta?: CriteriaSetMeta }) {
  return (
    <ul className="space-y-1 text-sm">
      {refs.map((ref, index) => (
        <li key={index} className="flex flex-wrap gap-x-2">
          <span className="font-medium">{articleLabel({ ...ref, clause: ref.clause ?? undefined }, meta?.legalSources ?? [])}</span>
          <span className="text-slate-500">“{ref.verifyText}”</span>
          <span className="text-amber-700">{refStatusLabels[ref.status] ?? ref.status}</span>
        </li>
      ))}
    </ul>
  );
}

function UnitLink({ unit }: { unit: { id: string; title: string } | null }) {
  if (!unit) return null;
  return (
    <Button variant="outline" size="sm" asChild>
      <Link href={criteriaSetUnitPath(unit.id)}>Sửa trong {unit.title}</Link>
    </Button>
  );
}

export function CriteriaSetLegalCheckPage() {
  const { meta, legalCheck, refresh } = useCriteriaSetLegalCheck();
  const data = legalCheck.data;
  const contractName = (code: string) => meta.data?.contractTypes.find((type) => type.code === code)?.name ?? code;
  const total = (data?.checks.length ?? 0) + (data?.requiredContent.length ?? 0);

  return (
    <div className="space-y-5">
      <Button variant="ghost" asChild>
        <Link href={criteriaSetsPath}>
          <ArrowLeft size={16} /> Bộ tiêu chí rà soát
        </Link>
      </Button>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">Căn cứ pháp lý</p>
          <h1 className="mt-2 text-3xl font-bold">Tiêu chí cần xem lại</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
            Mọi điều luật mà phiên bản đang áp dụng trích dẫn được kiểm tra lại mỗi khi một văn bản trong kho pháp lý được nạp,
            sửa hoặc xoá. Tiêu chí Vi phạm có điều luật không xác minh được sẽ báo “Chưa xác minh được” khi rà soát; hãy sửa trong
            bản nháp rồi áp dụng phiên bản mới.
          </p>
        </div>
        <Button variant="outline" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
          <RefreshCw size={16} className={refresh.isPending ? "animate-spin" : ""} /> Kiểm tra lại ngay
        </Button>
      </header>
      {(legalCheck.error ?? refresh.error) && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {(legalCheck.error ?? refresh.error)?.message}
        </p>
      )}
      {!data ? (
        <p className="py-12 text-center text-slate-500">{legalCheck.isPending ? "Đang tải…" : ""}</p>
      ) : (
        <>
          <section
            className={`rounded-2xl border p-5 shadow-sm ${total ? "border-amber-200 bg-amber-50/60" : "border-emerald-200 bg-emerald-50/60"}`}
          >
            <p className="flex items-center gap-2 text-sm font-medium">
              {total ? null : <CheckCircle2 size={16} className="text-emerald-700" />}
              Phiên bản {data.version}: {data.verifiedLegalRefs ?? "—"}/{data.legalRefs ?? "—"} điều luật xác minh được
              {total ? ` · ${total} mục cần xem lại` : " · không có mục nào cần xem lại"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Kiểm tra lúc {formatVietnamDateTime(data.checkedAt)}
              {data.trigger ? ` · ${verificationTriggerLabels[data.trigger] ?? data.trigger}` : ""}
            </p>
          </section>

          {data.checks.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Tiêu chí ({data.checks.length})</h2>
              {data.checks.map((check) => (
                <article key={check.checkCode} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="font-medium">
                      <code className="mr-2 font-mono text-sm">{check.checkCode}</code>
                      {check.title}
                    </p>
                    <UnitLink unit={check.unit} />
                  </div>
                  <RefList refs={check.refs} meta={meta.data} />
                </article>
              ))}
            </section>
          )}

          {data.requiredContent.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Nội dung bắt buộc ({data.requiredContent.length})</h2>
              {data.requiredContent.map((item) => (
                <article key={item.contractType} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="font-medium">{contractName(item.contractType)}</p>
                    <UnitLink unit={item.unit} />
                  </div>
                  <RefList refs={item.refs} meta={meta.data} />
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
