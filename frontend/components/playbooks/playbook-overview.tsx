"use client";
import Link from "next/link";
import { ArrowRight, BookCheck, CircleAlert, FilePenLine, FlaskConical, Rocket, Scale } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePlaybookOverview } from "@/hooks/playbooks/use-playbook-overview";
import {
  playbookLegalCheckPath,
  playbookPublishPath,
  playbookReleasesPath,
  playbookTestRunsPath,
  playbookUnitPath,
  unitKindDescriptions,
  unitKindLabels,
  verificationTriggerLabels,
} from "@/config/playbooks";
import { formatVietnamDateTime } from "@/lib/format/date-time";
import type { PlaybookUnitKind, PlaybookUnitSummary } from "@/types/playbooks";

const KIND_ORDER: PlaybookUnitKind[] = ["facts", "contract", "clause"];

function StatusCard({
  icon,
  title,
  children,
  tone = "default",
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  tone?: "default" | "warning";
}) {
  return (
    <section
      className={`rounded-2xl border p-5 shadow-sm ${tone === "warning" ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"}`}
    >
      <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
        {icon}
        {title}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function UnitRow({ unit }: { unit: PlaybookUnitSummary }) {
  return (
    <Link
      href={playbookUnitPath(unit.id)}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition hover:border-blue-300 hover:bg-blue-50/40"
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

export function PlaybookOverview() {
  const { units, releases, legalCheck, activeRelease, pendingUnits } = usePlaybookOverview();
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
            <Link href={playbookTestRunsPath}>
              <FlaskConical size={16} /> Chạy thử
            </Link>
          </Button>
          <Button asChild>
            <Link href={playbookPublishPath}>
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

      <div className="grid gap-4 lg:grid-cols-3">
        <StatusCard icon={<BookCheck size={17} />} title="Phiên bản đang áp dụng">
          {activeRelease ? (
            <>
              <p className="text-2xl font-bold">{activeRelease.version}</p>
              <p className="mt-1 text-sm text-slate-500">
                Từ {formatVietnamDateTime(activeRelease.publishedAt)} ·{" "}
                {activeRelease.stats.approvedChecks}/{activeRelease.stats.checks} tiêu chí đang dùng
              </p>
              <Link className="mt-2 inline-block text-sm text-blue-700 hover:underline" href={playbookReleasesPath}>
                Lịch sử phiên bản ({releases.data?.length ?? 0})
              </Link>
            </>
          ) : (
            <p className="text-sm text-slate-500">{releases.isPending ? "Đang tải…" : "Chưa có phiên bản."}</p>
          )}
        </StatusCard>

        <StatusCard
          icon={needsReview ? <CircleAlert size={17} /> : <Scale size={17} />}
          title="Căn cứ pháp lý"
          tone={needsReview ? "warning" : "default"}
        >
          {legalCheck.data ? (
            <>
              <p className="text-2xl font-bold">
                {legalCheck.data.verifiedLegalRefs ?? "—"}/{legalCheck.data.legalRefs ?? "—"}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {needsReview
                  ? `${needsReview} mục có điều luật chưa xác minh được, cần xem lại`
                  : "Mọi điều luật trích dẫn đều xác minh được trong kho pháp lý"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Kiểm tra lúc {formatVietnamDateTime(legalCheck.data.checkedAt)}
                {legalCheck.data.trigger ? ` · ${verificationTriggerLabels[legalCheck.data.trigger] ?? legalCheck.data.trigger}` : ""}
              </p>
              <Link className="mt-2 inline-block text-sm text-blue-700 hover:underline" href={playbookLegalCheckPath}>
                {needsReview ? "Xem tiêu chí cần xem lại" : "Xem chi tiết"}
              </Link>
            </>
          ) : (
            <p className="text-sm text-slate-500">{legalCheck.isPending ? "Đang tải…" : "Chưa có dữ liệu."}</p>
          )}
        </StatusCard>

        <StatusCard
          icon={<FilePenLine size={17} />}
          title="Thay đổi chưa áp dụng"
          tone={pendingUnits.length ? "warning" : "default"}
        >
          <p className="text-2xl font-bold">{units.isPending ? "…" : pendingUnits.length}</p>
          <p className="mt-1 text-sm text-slate-600">
            {pendingUnits.length
              ? pendingUnits.map((unit) => unit.title).join(", ")
              : "Bản nháp trùng với phiên bản đang áp dụng"}
          </p>
        </StatusCard>
      </div>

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
