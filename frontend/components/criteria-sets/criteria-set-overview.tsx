"use client";
import Link from "next/link";
import { ArrowRight, BookCheck, CircleAlert, FilePenLine, FlaskConical, Rocket, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { useCriteriaSetOverview } from "@/hooks/criteria-sets/use-criteria-set-overview";
import {
  criteriaSetLegalCheckPath,
  criteriaSetPublishPath,
  criteriaSetReleasesPath,
  criteriaSetTestRunsPath,
  criteriaSetUnitPath,
  unitKindDescriptions,
  unitKindLabels,
  verificationTriggerLabels,
} from "@/config/criteria-sets";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { CriteriaSetUnitKind, CriteriaSetUnitSummary } from "@/types/criteria-sets";

const KIND_ORDER: CriteriaSetUnitKind[] = ["facts", "contract", "clause"];

function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link className="mt-2 inline-block text-ui-meta font-semibold text-primary hover:underline" href={href}>
      {children}
    </Link>
  );
}

function UnitRow({ unit }: { unit: CriteriaSetUnitSummary }) {
  return (
    <Link
      href={criteriaSetUnitPath(unit.id)}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-3.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
    >
      <div className="min-w-0">
        <p className="font-medium text-slate-900">{unit.title}</p>
        <p className="mt-0.5 text-xs text-slate-500">
          {unit.kind === "facts"
            ? `${unit.facts ?? 0} điều kiện`
            : `${unit.approvedChecks}/${unit.checks} tiêu chí đang dùng · mã ${unit.key}`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {unit.status === "retired" && <Badge variant="neutral">Tạm ngừng</Badge>}
        {!unit.published && <Badge variant="info">Chưa từng áp dụng</Badge>}
        {unit.hasUnpublishedChanges && <Badge variant="warning">Có thay đổi chưa áp dụng</Badge>}
        <ArrowRight size={16} className="text-slate-400" />
      </div>
    </Link>
  );
}

export function CriteriaSetOverview() {
  const { units, releases, legalCheck, activeRelease, pendingUnits } = useCriteriaSetOverview();
  const error = units.error ?? releases.error ?? legalCheck.error;
  const needsReview = (legalCheck.data?.checks.length ?? 0) + (legalCheck.data?.requiredContent.length ?? 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600">Quản lý nội dung</p>
          <h1 className="mt-2 text-3xl font-bold">Bộ tiêu chí rà soát</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-500">
            Tiêu chí AI dùng để chấm hợp đồng. Sửa trên bản nháp, kiểm tra, chạy thử trên hợp đồng mẫu rồi áp dụng thành
            phiên bản mới; các lượt rà soát đang chạy vẫn giữ phiên bản cũ.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={criteriaSetTestRunsPath}>
              <FlaskConical size={16} /> Chạy thử
            </Link>
          </Button>
          <Button asChild>
            <Link href={criteriaSetPublishPath}>
              <Rocket size={16} /> Kiểm tra &amp; áp dụng
              {pendingUnits.length > 0 && <Badge variant="warning">{pendingUnits.length}</Badge>}
            </Link>
          </Button>
        </div>
      </header>

      {error && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error.message}
          <Button
            variant="ghost"
            onClick={() => {
              void units.refetch();
              void releases.refetch();
              void legalCheck.refetch();
            }}
          >
            Tải lại
          </Button>
        </p>
      )}

      <StatGrid label="Tình trạng bộ tiêu chí">
        <StatCard
          label="Phiên bản đang áp dụng"
          icon={BookCheck}
          tone="blue"
          pending={releases.isPending}
          value={activeRelease?.version ?? "Chưa có"}
          hint={
            activeRelease
              ? `Từ ${formatVietnamDateTime(activeRelease.publishedAt)} · ${activeRelease.stats.approvedChecks}/${activeRelease.stats.checks} tiêu chí đang dùng`
              : "Chưa có phiên bản nào được áp dụng"
          }
        >
          <CardLink href={criteriaSetReleasesPath}>Lịch sử phiên bản ({releases.data?.length ?? 0})</CardLink>
        </StatCard>
        <StatCard
          label="Căn cứ pháp lý"
          icon={needsReview ? CircleAlert : Scale}
          tone="emerald"
          alert={needsReview > 0}
          pending={legalCheck.isPending}
          value={
            legalCheck.data
              ? `${legalCheck.data.verifiedLegalRefs ?? "—"}/${legalCheck.data.legalRefs ?? "—"}`
              : "—"
          }
          hint={
            legalCheck.data
              ? needsReview
                ? `${needsReview} mục có điều luật chưa xác minh được, cần xem lại`
                : "Mọi điều luật trích dẫn đều xác minh được trong kho pháp lý"
              : "Chưa có dữ liệu"
          }
        >
          {legalCheck.data && (
            <>
              <p className="m-0 mt-1">
                Kiểm tra lúc {formatVietnamDateTime(legalCheck.data.checkedAt)}
                {legalCheck.data.trigger ? ` · ${verificationTriggerLabels[legalCheck.data.trigger] ?? legalCheck.data.trigger}` : ""}
              </p>
              <CardLink href={criteriaSetLegalCheckPath}>{needsReview ? "Xem tiêu chí cần xem lại" : "Xem chi tiết"}</CardLink>
            </>
          )}
        </StatCard>
        <StatCard
          label="Thay đổi chưa áp dụng"
          icon={FilePenLine}
          tone="violet"
          alert={pendingUnits.length > 0}
          pending={units.isPending}
          value={pendingUnits.length}
          hint={
            pendingUnits.length
              ? pendingUnits.map((unit) => unit.title).join(", ")
              : "Bản nháp trùng với phiên bản đang áp dụng"
          }
        >
          {pendingUnits.length > 0 && <CardLink href={criteriaSetPublishPath}>Kiểm tra &amp; áp dụng</CardLink>}
        </StatCard>
      </StatGrid>

      {units.isPending ? (
        <p className="py-12 text-center text-slate-500">Đang tải bộ tiêu chí…</p>
      ) : (
        KIND_ORDER.map((kind) => {
          const items = (units.data ?? []).filter((unit) => unit.kind === kind);
          if (!items.length) return null;
          return (
            <section key={kind} className="space-y-3">
              <div>
                <h2 className="text-lg font-semibold">{unitKindLabels[kind]}</h2>
                <p className="text-sm text-slate-500">{unitKindDescriptions[kind]}</p>
              </div>
              <div className="grid gap-2 xl:grid-cols-2">
                {items.map((unit) => (
                  <UnitRow key={unit.id} unit={unit} />
                ))}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
